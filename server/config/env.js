import { z } from 'zod';

// Treats an empty value in .env (e.g. `SMTP_HOST=`) as not set.
const optional = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

// Validates required environment variables once at startup so a missing key
// fails loudly instead of surfacing later as an obscure runtime error.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  CLIENT_URL: z.url().default('http://127.0.0.1:5173'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(24),
  // Password given to every account created by `npm run seed`.
  SEED_DEFAULT_PASSWORD: z.string().min(8, 'SEED_DEFAULT_PASSWORD must be at least 8 characters').default('Diwan@2026'),
  // Email. Without SMTP_HOST, emails are printed to the server console instead of sent (development only).
  SMTP_HOST: optional(z.string()),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: optional(z.string()),
  SMTP_PASS: optional(z.string()),
  MAIL_FROM: z.string().default('Diwan <no-reply@diwan.local>'),
  // Sends every email to this inbox instead (original recipient shown in the subject). For demo accounts.
  MAIL_OVERRIDE_TO: optional(z.email('MAIL_OVERRIDE_TO must be an email address')),
  OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration (see server/.env.example):');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && !parsed.data.SMTP_HOST) {
  console.error('Invalid environment configuration: SMTP_HOST is required in production.');
  process.exit(1);
}

const env = Object.freeze({
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
});

export default env;
