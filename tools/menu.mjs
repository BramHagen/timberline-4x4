// Pictures of the start screen for every route and vehicle. usage: node tools/menu.mjs <base url> <out prefix>
import { chromium } from 'playwright-core'
const [base, out] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '1536x960').split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
page.setDefaultTimeout(15000)
page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 800)))
try {
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 45000 })
  for (const [i, id] of ['morning-loop', 'ridge-run', 'last-light'].entries()) {
    if (i) {
      const t = Date.now()
      await page.click(`.route input[value=${id}]`)
      await page.click('[aria-label="Next vehicle"]')
      await page.waitForFunction((r) => stage.world?.cfg.id === r && !document.getElementById('veil').classList.contains('on'), id)
      console.log(id, 'shown after', Date.now() - t, 'ms')
    }
    await page.waitForTimeout(1700)
    await page.screenshot({ path: `${out}-${i}.jpg`, type: 'jpeg', quality: 90 })
  }
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
