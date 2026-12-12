import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const externalUrl = process.env.WECHAT_TEST_URL
const server = externalUrl
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 4254 } })
const url = externalUrl || server.resolvedUrls.local[0]
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=user-gesture-required',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ],
})
try {
  const page = await browser.newPage({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.60',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('Blocked', 'NotAllowedError'))
    const original = HTMLMediaElement.prototype.play
    const getMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    )
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.cameraStream = await getMedia(constraints)
      return window.cameraStream
    }
    const schedule = window.setTimeout
    window.setTimeout = (fn, ms, ...args) =>
      schedule(fn, ms === 40000 && window.stallCamera ? 600 : ms, ...args)
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement && window.stallCamera)
        return new Promise(() => {})
      if (this instanceof HTMLVideoElement) return original.call(this)
      window.played = this
      window.playClicked = navigator.userActivation.isActive
      return original.call(this)
    }
  })
  const loads = []
  page.on('request', (r) => {
    if (r.url().endsWith('/winter-wind.mp3')) loads.push(r.url())
  })
  await page.goto(url)
  await page.waitForSelector('#toggle')
  assert.deepEqual(loads, [])
  await page.tap('#music')
  await page.waitForSelector('#music[aria-pressed=true]')
  await page.waitForFunction(() => window.played?.currentTime > 0.1)
  assert.equal(await page.evaluate(() => window.playClicked), true)
  assert.equal(loads[0], new URL('winter-wind.mp3', url).href)
  await page.tap('#music')
  assert.equal(await page.evaluate(() => window.played.paused), true)
  await page.tap('#music')
  await page.waitForFunction(() => window.played && !window.played.paused)
  await page.tap('#music')
  await page.tap('#camera')
  await page.waitForFunction(() =>
    document.querySelector('#camera').textContent.includes('关闭手势'),
  )
  await page.waitForFunction(
    () => document.querySelector('.tracking-video')?.currentTime > 0.1,
  )
  await page.tap('#camera')
  assert.equal(await page.evaluate(() => window.cameraStream.active), false)
  await page.evaluate(() => {
    window.stallCamera = true
  })
  await page.tap('#camera')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('摄像头画面未启动'),
  )
  assert.equal(await page.evaluate(() => window.cameraStream.active), false)
  assert.equal(await page.locator('.tracking-video').count(), 0)
  console.log(
    'WeChat compatibility: native playback, hand model and stalled-camera cleanup OK',
  )
} finally {
  await browser.close()
  await server?.close()
}
