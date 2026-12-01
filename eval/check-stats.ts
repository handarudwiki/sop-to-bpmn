import assert from 'node:assert/strict'
import { fallbackRole, rate, wilson } from './stats'

const near = (a: number, b: number) => Math.abs(a - b) < 0.005
const [lo, hi] = wilson(14, 15)
assert.ok(near(lo, 0.702) && near(hi, 0.988), `14/15 → ${lo}–${hi}`)
assert.deepEqual(wilson(0, 10).map((x) => Math.round(x * 1000)), [0, 278], '0/10 tetap punya batas atas')
assert.ok(near(wilson(10, 10)[0], 0.722), '10/10 tidak berarti pasti 100%')
assert.equal(rate(3, 4), '3/4 (75%, IK95% 30%–95%)')

const roles = ['Kepala Dinas', 'Kepala Subbagian Umum', 'Petugas Pelayanan']
assert.equal(fallbackRole('Komite Kredit', roles), 'Kepala Dinas')
assert.equal(fallbackRole('Kepala Cabang', roles), 'Kepala Dinas')
assert.equal(fallbackRole('Kepala Bidang Pendaftaran Penduduk', roles), 'Kepala Subbagian Umum')
assert.equal(fallbackRole('Analis Kredit', roles), 'Kepala Subbagian Umum')
assert.equal(fallbackRole('Tech Lead', roles), 'Kepala Subbagian Umum')
assert.equal(fallbackRole('Operator SIAK', roles), 'Petugas Pelayanan')
assert.equal(fallbackRole('Developer', roles), 'Petugas Pelayanan')
console.log('check-stats: ok')
