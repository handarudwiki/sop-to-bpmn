interface PdpTag {
  cat: "spesifik" | "umum" | "bebas"
  jenis: string
  pasal: string
}

const TAGS: Record<string, PdpTag> = {
  identitas: { cat: "umum", jenis: "identitas", pasal: "Ps. 4(3) f" },
  kesehatan: { cat: "spesifik", jenis: "kesehatan", pasal: "Ps. 4(2) a" },
  biometrik: { cat: "spesifik", jenis: "biometrik", pasal: "Ps. 4(2) b" },
  "catatan kejahatan": {
    cat: "spesifik",
    jenis: "catatan kejahatan",
    pasal: "Ps. 4(2) d",
  },
  "data anak": { cat: "spesifik", jenis: "data anak", pasal: "Ps. 4(2) e" },
  "keuangan pribadi": {
    cat: "spesifik",
    jenis: "keuangan pribadi",
    pasal: "Ps. 4(2) f",
  },
}
const EXEMPLARS: [string, string | null][] = [
  ...[
    "Nama Pegawai",
    "No. KTP",
    "Domisili Saat Ini",
    "No. Telepon Seluler",
    "Hari dan Tanggal Kelahiran",
    "Gender",
    "Status Nikah",
    "Foto Diri",
    "Kewarganegaraan",
    "Agama",
    "Nomor Paspor",
    "Nama Ibu Kandung",
  ].map((x): [string, string] => [x, "identitas"]),
  ...[
    "Rekam Medis",
    "Diagnosa Dokter",
    "Surat Sakit",
    "Hasil Rontgen",
    "Riwayat Alergi",
    "Kondisi Kesehatan",
    "Surat Bebas Narkoba",
  ].map((x): [string, string] => [x, "kesehatan"]),
  ...[
    "Sidik Jari Pemohon",
    "Swafoto Pemegang Rekening",
    "Data Wajah",
    "Pemindaian Retina",
  ].map((x): [string, string] => [x, "biometrik"]),
  ...["Riwayat Kriminal", "Surat Kelakuan Baik", "Catatan Pidana"].map(
    (x): [string, string] => [x, "catatan kejahatan"],
  ),
  ...["Nama Anak", "Data Siswa", "Akta Lahir Anak", "Nomor Induk Siswa"].map(
    (x): [string, string] => [x, "data anak"],
  ),
  ...[
    "Rekening Pribadi",
    "Gaji Bulanan",
    "Saldo Tabungan",
    "Nomor Kartu Kredit",
    "Bukti Penghasilan",
  ].map((x): [string, string] => [x, "keuangan pribadi"]),
  ...[
    "Nama Dinas",
    "Nomor Agenda",
    "Tanggal Disposisi",
    "Hal",
    "Nilai Kontrak",
    "Kode Anggaran",
    "Nama Program",
    "Unit Kerja",
    "Lampiran Surat",
    "Status Berkas",
    "Rumah Sakit Rujukan",
    "Kantor Wilayah",
    "Rekening Kas Umum Daerah",
    "Nomor Registrasi Permohonan",
    "Tanggal Pengajuan",
  ].map((x): [string, null] => [x, null]),
]
const K = 3
// EMBED_BASE_URL: API embeddings OpenAI-compatible (Ollama: http://localhost:11434/v1 + EMBED_MODEL=bge-m3); kalau kosong pakai TEI_BASE_URL.
const openaiEmbed = () => !!process.env.EMBED_BASE_URL
const minSim = () =>
  Number(process.env.PDP_MIN_SIM) || (openaiEmbed() ? 0.82 : 0.86)

const cache = new Map<string, number[]>()

async function embed(texts: string[]): Promise<number[][]> {
  const missing = [...new Set(texts.filter((t) => !cache.has(t)))]
  for (let i = 0; i < missing.length; i += 32) {
    const batch = missing.slice(i, i + 32)
    const vecs = openaiEmbed()
      ? await openaiVectors(batch)
      : await teiVectors(batch)
    batch.forEach((t, k) => cache.set(t, vecs[k]))
  }
  return texts.map((t) => cache.get(t)!)
}

async function teiVectors(batch: string[]): Promise<number[][]> {
  const r = await fetch(
    `${process.env.TEI_BASE_URL!.replace(/\/+$/, "")}/embed`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inputs: batch.map((t) => `query: ${t}`),
        normalize: true,
        truncate: true,
      }),
      signal: AbortSignal.timeout(20_000),
    },
  )
  if (!r.ok)
    throw new Error(`Layanan embedding mengembalikan error (${r.status}).`)
  return (await r.json()) as number[][]
}

async function openaiVectors(batch: string[]): Promise<number[][]> {
  const r = await fetch(
    `${process.env.EMBED_BASE_URL!.replace(/\/+$/, "")}/embeddings`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.EMBED_API_KEY
          ? { Authorization: `Bearer ${process.env.EMBED_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        model: process.env.EMBED_MODEL || "bge-m3",
        input: batch,
      }),
      signal: AbortSignal.timeout(20_000),
    },
  )
  if (!r.ok)
    throw new Error(`Layanan embedding mengembalikan error (${r.status}).`)
  const data = (
    (await r.json()) as { data: { embedding: number[]; index: number }[] }
  ).data.sort((a, b) => a.index - b.index)
  return data.map(({ embedding: v }) => {
    const n = Math.hypot(...v) || 1
    return v.map((x) => x / n)
  })
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)

export const embeddingsEnabled = () =>
  !!(process.env.EMBED_BASE_URL || process.env.TEI_BASE_URL)

export async function classifyLabels(
  labels: string[],
): Promise<(PdpTag | null)[]> {
  if (!labels.length) return []
  const ex = await embed(EXEMPLARS.map(([t]) => t))
  const vecs = await embed(labels)
  return vecs.map((v) => {
    const near = ex
      .map((e, i) => ({ sim: dot(v, e), cls: EXEMPLARS[i][1] }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, K)
    const votes = new Map<string | null, number>()
    for (const n of near) votes.set(n.cls, (votes.get(n.cls) ?? 0) + n.sim)
    const [cls] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]
    return cls && near[0].cls === cls && near[0].sim >= minSim()
      ? TAGS[cls]
      : null
  })
}
