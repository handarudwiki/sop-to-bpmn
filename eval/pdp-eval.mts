// Pakai: npx tsx eval/pdp-eval.mts (butuh TEI_BASE_URL di .env.local)
const FF = (await import('node:path')).resolve(import.meta.dirname, '..')
process.chdir(FF)
Object.assign(process.env, (await import('node:util')).parseEnv((await import('node:fs')).readFileSync('.env.local', 'utf8')))
const { PDP_CASES } = await import(`${FF}/eval/pdp-cases.ts`)
const { classifyField, notPersonal } = await import(`${FF}/src/lib/controls/pdp.ts`)
const { classifyLabels } = await import(`${FF}/server/pdp.ts`)
const labels = PDP_CASES.map(([l]: [string]) => l)
const lex = PDP_CASES.map(([l, exp]: [string, string | null]) => classifyField({ name: l.toLowerCase().replace(/\W+/g, '_'), label: l, type: exp === 'isi bebas' ? 'INPUT_TEXTAREA' : 'INPUT_TEXT' })?.jenis ?? null)
const t0 = Date.now()
const emb = (await classifyLabels(labels)).map((t: any) => t?.jenis ?? null)
const ms = Date.now() - t0
const hyb = lex.map((x: string | null, i: number) => x ?? (notPersonal({ name: '', label: labels[i] }) ? null : emb[i]))
const score = (pred: (string | null)[]) => {
  let exact = 0, tp = 0, fp = 0, fn = 0
  PDP_CASES.forEach(([, exp]: [string, string | null], i: number) => {
    if (pred[i] === exp) exact++
    const p = !!pred[i] && pred[i] !== 'isi bebas', e = !!exp && exp !== 'isi bebas'
    if (p && e) tp++; else if (p && !e) fp++; else if (!p && e) fn++
  })
  const prec = tp / Math.max(1, tp + fp), rec = tp / Math.max(1, tp + fn)
  return `tepat jenis ${exact}/${PDP_CASES.length} · presisi ${(prec * 100).toFixed(0)}% · recall ${(rec * 100).toFixed(0)}%`
}
console.log('leksikon       :', score(lex))
console.log('embedding (TEI):', score(emb), `· ${ms} ms untuk ${labels.length} label (termasuk prototipe)`)
console.log('gabungan       :', score(hyb))
PDP_CASES.forEach(([l, exp]: [string, string | null], i: number) => { if (hyb[i] !== exp) console.log(`  salah gabungan: "${l}" → ${hyb[i]} (seharusnya ${exp})`) })
