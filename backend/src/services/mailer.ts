import nodemailer, { type Transporter } from "nodemailer";
import { env, isProduction } from "../config/env.js";

let cachedTransporter: Transporter | null = null;
let usingJsonFallback = false;

async function getTransporter(): Promise<Transporter> {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }

  if (isProduction) {
    throw new Error(
      "SMTP configuration missing in production. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS."
    );
  }

  try {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    console.log(
      `[Mailer] Using Nodemailer Ethereal test SMTP account (${testAccount.user}). Preview URLs will be logged below.`
    );
    return cachedTransporter;
  } catch {
    usingJsonFallback = true;
    cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
    console.warn(
      "[Mailer] SMTP credentials not set and Ethereal unavailable offline. Using dev console transport."
    );
    return cachedTransporter;
  }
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
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: env.SMTP_FROM,
    to: params.to,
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

  if (!isProduction) {
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      console.log(`[Mailer] Verification email preview URL: ${previewUrl}`);
    } else if (usingJsonFallback) {
      console.log(`[Mailer] Dev verification link for ${params.to}: ${params.verifyUrl}`);
    } else {
      console.log(
        `[Mailer] Verification email queued via ${env.SMTP_HOST} (from=${env.SMTP_FROM}, to=${params.to}, response=${info.response})`
      );
      console.log(`[Mailer] Dev verification link: ${params.verifyUrl}`);
    }
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<void> {
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: env.SMTP_FROM,
    to: params.to,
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

  if (!isProduction) {
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      console.log(`[Mailer] Password reset email preview URL: ${previewUrl}`);
    } else if (usingJsonFallback) {
      console.log(`[Mailer] Dev password reset link for ${params.to}: ${params.resetUrl}`);
    } else {
      console.log(
        `[Mailer] Password reset email queued via ${env.SMTP_HOST} (from=${env.SMTP_FROM}, to=${params.to}, response=${info.response})`
      );
      console.log(`[Mailer] Dev password reset link: ${params.resetUrl}`);
    }
  }
}
