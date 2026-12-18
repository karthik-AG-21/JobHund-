import { z } from "zod";
import { canonicalSkill, isValidSkill, skillIdentity } from "../services/skillNormalization.js";

const emailField = z
  .string()
  .trim()
  .min(1, "Email address is required")
  .email("Please enter a valid email address")
  .max(254, "Email address is too long")
  .transform((val) => val.toLowerCase());

const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(100, "Full name must be at most 100 characters"),
    email: emailField,
    password: passwordField,
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, "Verification token is required"),
});

export const resendVerificationSchema = z.object({
  email: emailField,
});

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password is too long"),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, "Reset token is required"),
    password: passwordField,
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

import { stacks, levels } from "../services/profile.js";
const clean = z
  .string()
  .trim()
  .regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]*$/);
const skillField = z
  .string()
  .trim()
  .min(1, "Skills cannot be empty")
  .max(40, "Skills must be 40 characters or less")
  .refine(isValidSkill, "Use only letters, numbers, spaces, +, #, ., -, and /")
  .transform(canonicalSkill);
const skillsField = z
  .array(skillField)
  .max(50, "Maximum 50 skills allowed")
  .superRefine((skills, ctx) => {
    const seen = new Set<string>();
    skills.forEach((skill, index) => {
      const key = skillIdentity(skill);
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "Duplicate skills are not allowed",
          path: [index],
        });
      }
      seen.add(key);
    });
  });
export const updateProfileSchema = z
  .object({
    headline: clean.max(160).optional(),
    targetRole: clean.max(100).optional(),
    primaryStack: z.enum(stacks).optional(),
    secondaryStacks: z.array(z.enum(stacks)).max(2).optional(),
    experienceLevel: z.enum(levels).optional(),
    education: clean.max(1500).optional(),
    projects: clean.max(2000).optional(),
    experience: clean.max(2000).optional(),
    resume: z.never().optional(),
    links: clean
      .max(1500)
      .refine(
        (v) =>
          !v ||
          v
            .split(/\s+/)
            .every((s) => /^https:\/\//i.test(s) && URL.canParse(s)),
        "Use HTTPS links separated by spaces",
      )
      .optional(),
    fullName: clean.min(2).max(100).optional(),
    skills: skillsField.optional(),
  })
  .strict()
  .refine(v=>Object.keys(v).length>0,"Choose a profile field to save")
  .refine(
    (v) =>
      (!v.secondaryStacks ||
        new Set(v.secondaryStacks).size === v.secondaryStacks.length) &&
      (!v.primaryStack ||
        !v.secondaryStacks ||
        !v.secondaryStacks.includes(v.primaryStack)),
    "Choose distinct stacks",
  );
