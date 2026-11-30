// Konfigurasi Prisma ORM 7 (nama prisma7.config.ts supaya tidak bentrok dengan format Prisma 8).
import { defineConfig, env } from 'prisma/config'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// .env.local harus menang atas environment shell: shell bisa membawa DATABASE_URL milik proyek lain.
try {
  Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
} catch {}
try {
  process.loadEnvFile('.env')
} catch {}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
})
