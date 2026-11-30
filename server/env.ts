// Dimuat paling awal supaya modul lain membaca process.env yang sudah terisi.
try {
  process.loadEnvFile('.env')
} catch {
  // .env opsional; variabel bisa datang dari environment.
}
