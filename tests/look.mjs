import { preview } from 'vite'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const server = await preview({ preview: { host: '127.0.0.1', port: 4243 } })
try {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      reducedMotion: 'reduce',
    })
    p.on('pageerror', console.log)
    p.on('console', (m) => console.log(m.text().slice(0, 600)))
    await p.goto(server.resolvedUrls.local[0])
    await p.waitForTimeout(650)
    await p.screenshot({ path: tmpdir() + '/' + width + '.png' })
    await p.click('#letters button:enabled')
    await p.screenshot({ path: tmpdir() + '/letter' + width + '.png' })
    await p.click('#letter .close')
    if (width === 1280) {
      await p.mouse.click(600, 400)
      await p.screenshot({ path: tmpdir() + '/scatter.png' })
    }
    await p.click('#guide')
    await p.screenshot({ path: tmpdir() + '/guide' + width + '.png' })
    await p.click('[data-play="heart"]')
    await p.screenshot({ path: tmpdir() + '/heart' + width + '.png' })
    await p.close()
  }
} finally {
  await browser.close()
  await server.close()
}
