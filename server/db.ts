// Prisma Client (PostgreSQL lewat driver adapter pg). Dibuat saat pertama dipakai supaya skrip tanpa DB
// (mis. check:compliance) tidak butuh DATABASE_URL.
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'

let client: PrismaClient | null = null

export function prisma(): PrismaClient {
  if (client) return client
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum di-set di .env')
  client = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 }) })
  return client
}
