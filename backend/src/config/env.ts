import { z } from "zod";

const DEVELOPMENT_SESSION_SECRET = "adivka-local-session-secret-change-before-deploy-32chars";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  WEB_ORIGIN: z.string().url().default("http://127.0.0.1:3000"),
  DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().url().default("redis://127.0.0.1:6379"),
  DEV_AUTH_ENABLED: z.stringbool().default(true),
  AUTH_SESSION_SECRET: z.string().min(32).default(DEVELOPMENT_SESSION_SECRET),
  AUTH_SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  SMS_PROVIDER: z.enum(["none", "twilio"]).default("none"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  INVENTORY_HOLD_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  RAZORPAY_CAPTURE_AUTHORIZED: z.stringbool().default(false),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const invalidNames = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Invalid environment configuration for: ${invalidNames}`);
}

const config = parsed.data;

if (new URL(config.WEB_ORIGIN).origin !== config.WEB_ORIGIN) {
  throw new Error("WEB_ORIGIN must contain only the scheme and host, without a path or query.");
}

if (config.NODE_ENV === "production" && config.DEV_AUTH_ENABLED) {
  throw new Error("DEV_AUTH_ENABLED must be false in production.");
}

if (config.NODE_ENV === "production" && !process.env.AUTH_SESSION_SECRET) {
  throw new Error("AUTH_SESSION_SECRET must be explicitly configured in production.");
}

if (config.NODE_ENV === "production" && config.AUTH_SESSION_SECRET === DEVELOPMENT_SESSION_SECRET) {
  throw new Error("AUTH_SESSION_SECRET must not use the local development value in production.");
}

if (Boolean(config.RESEND_API_KEY) !== Boolean(config.EMAIL_FROM)) {
  throw new Error("RESEND_API_KEY and EMAIL_FROM must be configured together.");
}

if (config.NODE_ENV === "production" && !config.RESEND_API_KEY) {
  throw new Error("RESEND_API_KEY and EMAIL_FROM must be configured in production.");
}

const twilioVars = [config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN, config.TWILIO_FROM_NUMBER];
if (twilioVars.some(Boolean) && !twilioVars.every(Boolean)) {
  throw new Error("All TWILIO_* variables must be configured together.");
}

if (config.SMS_PROVIDER === "twilio" && !twilioVars.every(Boolean)) {
  throw new Error("SMS_PROVIDER=twilio requires all TWILIO_* variables.");
}

if (
  config.NODE_ENV === "production" &&
  (!config.DATABASE_URL || !process.env.REDIS_URL || !process.env.WEB_ORIGIN)
) {
  throw new Error(
    "DATABASE_URL, REDIS_URL, and WEB_ORIGIN must be explicitly configured in production.",
  );
}

if (config.NODE_ENV === "production" && !process.env.INVENTORY_HOLD_MINUTES) {
  throw new Error("INVENTORY_HOLD_MINUTES must be explicitly configured in production.");
}

if (config.NODE_ENV === "production" && (config.RAZORPAY_KEY_ID || config.RAZORPAY_KEY_SECRET)) {
  throw new Error("This implementation only supports Razorpay test-mode credentials.");
}

if (Boolean(config.RAZORPAY_KEY_ID) !== Boolean(config.RAZORPAY_KEY_SECRET)) {
  throw new Error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured together.");
}

if (config.RAZORPAY_KEY_ID && !config.RAZORPAY_KEY_ID.startsWith("rzp_test_")) {
  throw new Error("Only Razorpay test-mode keys are accepted by this implementation.");
}

const cloudinaryVars = [
  config.CLOUDINARY_CLOUD_NAME,
  config.CLOUDINARY_API_KEY,
  config.CLOUDINARY_API_SECRET,
];
if (cloudinaryVars.some(Boolean) && !cloudinaryVars.every(Boolean)) {
  throw new Error("All CLOUDINARY_* variables must be configured together.");
}

export const env = {
  ...config,
  DATABASE_URL:
    config.DATABASE_URL ?? "postgresql://adivka:adivka_dev@127.0.0.1:5432/adivka?schema=public",
};

export type AppEnvironment = typeof env;
