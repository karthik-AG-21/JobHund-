import { env } from "../config/env.js";

const BREVO_EMAIL_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const BREVO_TIMEOUT_MS = 10_000;

// Callers log only error.name. Never include provider bodies, request data or raw causes.
class BrevoDeliveryError extends Error {
  constructor(kind: "Configuration" | "Timeout" | "Network" | "HTTP", status?: number) {
    super(status === undefined
      ? "Brevo email delivery failed: " + kind
      : "Brevo email request failed with status " + status);
    this.name = "Brevo" + kind + (status ?? "") + "Error";
  }
}

interface BrevoEmail {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendBrevoEmail(email: BrevoEmail): Promise<void> {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    throw new BrevoDeliveryError("Configuration");
  }

  const signal = AbortSignal.timeout(BREVO_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(BREVO_EMAIL_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": env.BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: {
          email: env.BREVO_SENDER_EMAIL,
          name: env.BREVO_SENDER_NAME,
        },
        to: [
          {
            email: email.to,
            ...(email.toName ? { name: email.toName } : {}),
          },
        ],
        subject: email.subject,
        textContent: email.text,
        htmlContent: email.html,
      }),
      redirect: "error",
      signal,
    });
  } catch (error) {
    const timedOut = signal.aborted || (error instanceof Error && error.name === "TimeoutError");
    throw new BrevoDeliveryError(timedOut ? "Timeout" : "Network");
  }

  // Delivery is decided by the HTTP status. Do not parse or log the response body.
  if (response.body) {
    void response.body.cancel().catch(() => {
      // Failure to release the stream must not cause a duplicate send.
      console.warn("[mail] Brevo response stream cleanup failed.");
    });
  }
  if (!response.ok) throw new BrevoDeliveryError("HTTP", response.status);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildEmailHtml(options: {
  title: string;
  greeting: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  expiryNote: string;
}): string {
  const safeName = escapeHtml(env.APP_NAME);
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f5f6fb; padding:32px 16px; color:#0f172a;">
      <div style="max-width:520px; margin:0 auto; background:#ffffff; border-radius:16px; border:1px solid #e2e8f0; overflow:hidden;">
        <div style="background:linear-gradient(135deg, #4f46e5, #7c3aed); padding:24px 28px; color:#ffffff;">
          <div style="font-size:18px; font-weight:700; letter-spacing:-0.01em;">${safeName}</div>
          <div style="font-size:13px; opacity:0.88; margin-top:4px;">${escapeHtml(options.title)}</div>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 12px; font-size:15px; font-weight:600;">${escapeHtml(options.greeting)}</p>
          <p style="margin:0 0 22px; font-size:14px; line-height:1.6; color:#475569;">${escapeHtml(options.body)}</p>
          <a href="${escapeHtml(options.ctaUrl)}" style="display:inline-block; background:#4f46e5; color:#ffffff; text-decoration:none; font-size:14px; font-weight:600; padding:12px 22px; border-radius:10px;">
            ${escapeHtml(options.ctaLabel)}
          </a>
          <p style="margin:22px 0 0; font-size:12px; line-height:1.5; color:#64748b;">${escapeHtml(options.expiryNote)}</p>
          <p style="margin:12px 0 0; font-size:12px; line-height:1.5; color:#94a3b8; word-break:break-all;">
            Or copy and paste this link into your browser:<br />
            <span style="color:#4f46e5;">${escapeHtml(options.ctaUrl)}</span>
          </p>
        </div>
      </div>
    </div>
  `;
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  verifyUrl: string;
}): Promise<void> {
  await sendBrevoEmail({
    to: params.to,
    toName: params.fullName,
    subject: `Verify your ${env.APP_NAME} email address`,
    text: `Hi ${params.fullName},\n\nWelcome to ${env.APP_NAME}! Please verify your email address by opening the link below:\n${params.verifyUrl}\n\nThis link expires in ${env.EMAIL_VERIFICATION_TTL_MINUTES} minutes and can only be used once.\n`,
    html: buildEmailHtml({
      title: "Email Verification",
      greeting: `Hi ${params.fullName},`,
      body: `Welcome to ${env.APP_NAME}. Confirm your email address below to activate your account and access Jobs, Profile, and Tracker.`,
      ctaLabel: "Verify Email Address",
      ctaUrl: params.verifyUrl,
      expiryNote: `This link expires in ${Math.round(env.EMAIL_VERIFICATION_TTL_MINUTES / 60)} hours and can only be used once.`,
    }),
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<void> {
  await sendBrevoEmail({
    to: params.to,
    toName: params.fullName,
    subject: `Reset your ${env.APP_NAME} password`,
    text: `Hi ${params.fullName},\n\nWe received a request to reset your ${env.APP_NAME} password. Use the link below to choose a new password:\n${params.resetUrl}\n\nThis link expires in ${env.PASSWORD_RESET_TTL_MINUTES} minutes and can only be used once. If you did not request this, you can safely ignore this email.\n`,
    html: buildEmailHtml({
      title: "Password Reset",
      greeting: `Hi ${params.fullName},`,
      body: `We received a request to reset your ${env.APP_NAME} password. Click the button below to set a new password. All existing sessions will be signed out after reset.`,
      ctaLabel: "Reset Password",
      ctaUrl: params.resetUrl,
      expiryNote: `This link expires in ${env.PASSWORD_RESET_TTL_MINUTES} minutes and can only be used once. If you didn't request this, ignore this email.`,
    }),
  });
}

export interface DigestEmailJobItem {
  id: string;
  title: string;
  company?: string | null;
  location?: string | null;
  category?: string | null;
  experienceTier?: string | null;
  jobUrl: string;
}

export async function sendJobDigestEmail(params: {
  to: string;
  fullName: string;
  frequencyLabel: string;
  jobs: DigestEmailJobItem[];
  viewAllUrl: string;
  unsubscribeUrl: string;
}): Promise<void> {
  const safeName = escapeHtml(env.APP_NAME);
  const count = params.jobs.length;
  const subject = `${count} new IT ${count === 1 ? "job matches" : "jobs match"} your ${env.APP_NAME} profile`;

  const listItemsHtml = params.jobs
    .slice(0, 12)
    .map(
      (j) => `
      <li style="margin:0 0 12px; padding:12px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc;">
        <div style="font-size:14px; font-weight:600; color:#0f172a;">
          <a href="${escapeHtml(j.jobUrl)}" style="color:#4f46e5; text-decoration:none;">${escapeHtml(j.title)}</a>
        </div>
        <div style="font-size:12px; color:#475569; margin-top:4px;">
          ${escapeHtml([j.company || "Company", j.location, j.category].filter(Boolean).join(" · "))}
        </div>
      </li>`
    )
    .join("");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f6fb;padding:32px 16px;color:#0f172a;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
        <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:24px 28px;color:#ffffff;">
          <div style="font-size:18px;font-weight:700;">${safeName}</div>
          <div style="font-size:13px;opacity:0.9;margin-top:4px;">${escapeHtml(params.frequencyLabel)} Job Digest</div>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 12px;font-size:15px;font-weight:600;">Hi ${escapeHtml(params.fullName)},</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475569;">
            We found <strong>${count}</strong> new fresher IT ${count === 1 ? "opening" : "openings"} matching your skills and preferences.
          </p>
          <ul style="list-style:none;padding:0;margin:0 0 22px;">${listItemsHtml}</ul>
          <a href="${escapeHtml(params.viewAllUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:10px;">
            View Matching Jobs
          </a>
          <p style="margin:24px 0 0;font-size:12px;color:#64748b;">
            Don't want job digest emails? <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#4f46e5;">Unsubscribe from email alerts</a>.
          </p>
        </div>
      </div>
    </div>
  `;

  const textLines = [
    `Hi ${params.fullName},`,
    "",
    `${count} new IT jobs match your ${env.APP_NAME} profile:`,
    ...params.jobs
      .slice(0, 12)
      .map((j) => `- ${j.title} (${j.company || "Company"}): ${j.jobUrl}`),
    "",
    `View all matching jobs: ${params.viewAllUrl}`,
    `Unsubscribe: ${params.unsubscribeUrl}`,
  ];

  await sendBrevoEmail({
    to: params.to,
    toName: params.fullName,
    subject,
    text: textLines.join("\n"),
    html,
  });
}
