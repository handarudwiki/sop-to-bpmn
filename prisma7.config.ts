// Konfigurasi Prisma ORM 7 (nama prisma7.config.ts supaya tidak bentrok dengan format Prisma 8).
import { defineConfig, env } from 'prisma/config'

try {
  process.loadEnvFile('.env')
} catch {
  // .env opsional; DATABASE_URL bisa datang dari environment.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
})
