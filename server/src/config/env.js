import dotenv from 'dotenv'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
dotenv.config({ path: resolve(repositoryRoot, '.env') })

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/nexops'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32).optional(),
  JWT_EXPIRES_IN: z.string().default('1h'),
  METRICS_COLLECTION_INTERVAL_MS: z.coerce.number().int().min(1000).default(15000),
  HEALTH_CHECK_INTERVAL_MS: z.coerce.number().int().min(1000).default(30000),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),
  METRICS_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  MONITORING_SERVICE_ID: z.string().trim().optional(),
  MONITORING_AGENT_ID: z.string().trim().min(1).default('nexops-local-agent'),
  MONITORING_MODE: z.enum(['local', 'central']).default('local'),
  AGENT_TIMESTAMP_SKEW_MS: z.coerce.number().int().min(1000).max(86400000).default(300000),
  HEALTH_CHECK_BLOCK_PRIVATE_NETWORKS: z.enum(['true', 'false']).default('true')
    .transform((value) => value === 'true'),
  HEALTH_CHECK_TRUSTED_PRIVATE_HOSTS: z.string()
    .default('localhost,127.0.0.1,::1')
    .transform((value) => value.split(',').map((host) => host.trim().toLowerCase()).filter(Boolean)),
})

const configuredEnv = envSchema.parse({
  ...process.env,
  JWT_SECRET: process.env.JWT_SECRET?.trim() || undefined,
})
const isTestRun = process.env.npm_lifecycle_event === 'test'
const testSecret = 'nexops-test-only-secret-that-is-at-least-32-characters'

if (!configuredEnv.JWT_SECRET && isTestRun) {
  configuredEnv.JWT_SECRET = testSecret
}

if (!configuredEnv.JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters.')
}

if (
  configuredEnv.JWT_SECRET.includes('replace-with') ||
  configuredEnv.JWT_SECRET.includes('development-only-secret')
) {
  throw new Error('JWT_SECRET contains a placeholder value.')
}

export const env = configuredEnv
