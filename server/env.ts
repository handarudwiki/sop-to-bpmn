import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// .env.local harus menang atas environment shell: shell bisa membawa DATABASE_URL milik proyek lain.
try {
  Object.assign(process.env, parseEnv(readFileSync(process.env.FF_ENV_FILE || '.env.local', 'utf8')))
} catch {}
try {
  process.loadEnvFile('.env')
} catch {}
