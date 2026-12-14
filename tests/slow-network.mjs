import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4243 } })
const url = server.resolvedUrls.local[0]
let browser

try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(120000)

  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 120,
    downloadThroughput: 1024 * 1024,
    uploadThroughput: 512 * 1024,
  })

  await p.goto(url)
  await p.waitForFunction(() => document.querySelector('#camera').onclick !== null)
  await p.evaluate(() => {
    window.cameraLabels = []
    const span = document.querySelector('#camera span')
    const observer = new MutationObserver(() => {
      window.cameraLabels.push(span.textContent)
    })
    observer.observe(span, { childList: true, characterData: true, subtree: true })
  })

  const startedAt = Date.now()
  await p.click('#camera')
  await p.waitForSelector('#camera:has-text("关闭手势")', { timeout: 120000 })
  const elapsedMs = Date.now() - startedAt

  const labels = await p.evaluate(() => window.cameraLabels)
  const hasProgress = labels.some((text) => /\d+%/.test(text))
  console.log(`Slow network (~1MB/s) loaded in ${elapsedMs}ms, labels:`, labels)
  assert.ok(hasProgress, 'Expected percentage progress in #camera label')
  assert.equal(await p.innerText('#camera'), '关闭手势')

  await p.click('#camera')
  await p.close()
} finally {
  await browser?.close()
  await server.httpServer.close()
}
