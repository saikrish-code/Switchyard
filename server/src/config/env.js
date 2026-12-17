import { z } from 'zod';

// SPEC section 9 lists every variable. This is the only module that reads process.env.
const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DURATION = /^[1-9]\d*[smhd]$/;
const SECONDS_PER_UNIT = { s: 1, m: 60, h: 3600, d: 86400 };

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().regex(MONGO_URI, 'must start with mongodb:// or mongodb+srv://'),
    JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
    JWT_EXPIRES_IN: z.string().regex(DURATION, 'must look like 30m, 24h or 7d').default('24h'),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(31).default(12),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    RATE_LIMIT_ENABLED: z
      .enum(['true', 'false'], 'must be true or false')
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.BCRYPT_ROUNDS < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['BCRYPT_ROUNDS'],
        message: 'must be at least 10 in production',
      });
    }
  });

// `PORT=` in a .env file arrives as an empty string; treat it as unset so the default applies.
function withoutEmptyValues(source) {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
}

// '24h' -> 86400. The cookie lifetime and the token lifetime must come from the same number.
function toSeconds(duration) {
  return Number.parseInt(duration, 10) * SECONDS_PER_UNIT[duration.at(-1)];
}

function toConfig(env) {
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    port: env.PORT,
    mongodbUri: env.MONGODB_URI,
    jwtSecret: env.JWT_SECRET,
    sessionTtlSeconds: toSeconds(env.JWT_EXPIRES_IN),
    bcryptRounds: env.BCRYPT_ROUNDS,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    rateLimitEnabled: env.RATE_LIMIT_ENABLED,
  });
}

/**
 * Pure validation, so tests can call it without touching process.env.
 * Error lines name the variable and the rule, never the value: values may be secrets.
 * @param {Record<string, string | undefined>} source
 * @returns {{ ok: true, config: object } | { ok: false, errors: string[] }}
 */
export function parseEnv(source) {
  const result = envSchema.safeParse(withoutEmptyValues(source));
  if (result.success) return { ok: true, config: toConfig(result.data) };

  const errors = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  return { ok: false, errors };
}

/**
 * Fail fast: a server with a bad config must not start and fail later in a confusing way.
 * `exit` and `write` are injectable so the failure path can be tested.
 */
export function loadEnv({ source = process.env, exit = process.exit, write = console.error } = {}) {
  const result = parseEnv(source);
  if (result.ok) return result.config;

  write(
    ['Invalid environment configuration:', ...result.errors.map((e) => `  - ${e}`)].join('\n') +
      '\nSee server/.env.example for the full list.',
  );
  return exit(1);
}
