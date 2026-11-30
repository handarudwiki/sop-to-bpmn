import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const url = process.argv[2] || 'http://localhost:5181'
rmSync('dist-addon', { recursive: true, force: true })
mkdirSync('dist-addon/pkg/views', { recursive: true })
const index = JSON.parse(readFileSync('addon/index.json', 'utf8'))
index.config.parameters[0].value = url
writeFileSync('dist-addon/pkg/index.json', JSON.stringify(index, null, 2))
writeFileSync('dist-addon/pkg/views/remoteEntry.js', `window.FLOWFORGE_URL = ${JSON.stringify(url)};\n${readFileSync('public/addon/remoteEntry.js', 'utf8')}`)
execFileSync('zip', ['-qr', '../flowforge-addon.zip', '.'], { cwd: 'dist-addon/pkg' })
console.log(`dist-addon/flowforge-addon.zip (FlowForge di ${url})`)
