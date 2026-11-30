import { existsSync } from 'node:fs'
import { Config } from '@remotion/cli/config'

Config.setVideoImageFormat('jpeg')
Config.setJpegQuality(92)
Config.setCodec('h264')
Config.setCrf(18)
Config.setConcurrency(4)
// Cache webpack bisa ratusan MB; dimatikan supaya render tidak menghabiskan disk.
Config.setCachingEnabled(false)

// Chrome headless bawaan Remotion crash di macOS < 15 ("Target closed"); pakai Google Chrome yang terpasang bila ada.
const SYSTEM_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (process.platform === 'darwin' && existsSync(SYSTEM_CHROME)) {
  Config.setBrowserExecutable(SYSTEM_CHROME)
  Config.setChromeMode('chrome-for-testing')
}
