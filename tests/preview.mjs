// Render a short silent demonstration from actual frames of the static build.
// Mux Chrome's WebP frames directly, without a video encoder dependency.
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
const width = 864,
  height = 576,
  fps = 24
const u24 = (n) => Buffer.from([n, n >>> 8, n >>> 16])
function chunk(tag, data) {
  const head = Buffer.alloc(8)
  head.write(tag)
  head.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)])
}
const parts = [
  Buffer.from('WEBP'),
  chunk(
    'VP8X',
    Buffer.concat([Buffer.from([2, 0, 0, 0]), u24(width - 1), u24(height - 1)]),
  ),
  chunk('ANIM', Buffer.alloc(6)),
]
const server = await preview({ preview: { host: '127.0.0.1', port: 4251 } })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'no-preference',
  })
  const cdp = await p.context().newCDPSession(p)
  await p.addInitScript(() => {
    let next
    window.requestAnimationFrame = (cb) => {
      next = cb
      return 1
    }
    window.renderAt = (t) => next(t)
  })
  await p.goto(server.resolvedUrls.local[0])
  await p.waitForFunction(
    () => !!document.querySelector('#guide').onclick,
    null,
    { polling: 50 },
  )
  await p.evaluate(() => document.fonts.ready)
  const events = { 60: 'pinch', 132: 'heart', 179: 'fist', 215: 'open' }
  for (let i = 0; i < 272; i++) {
    const ms = Math.round((i * 1000) / fps)
    await p.evaluate(
      ({ ms, play }) => {
        if (play) {
          document.querySelector('#guide').click()
          document.querySelector('[data-play=' + play + ']').click()
          document.activeElement.blur()
        }
        window.renderAt(1000 + ms)
      },
      { ms, play: events[i] },
    )
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 88,
    })
    const image = Buffer.from(data, 'base64')
    let offset = 12
    while (
      offset + 8 <= image.length &&
      image.toString('ascii', offset, offset + 4) !== 'VP8 '
    ) {
      const size = image.readUInt32LE(offset + 4)
      const end = offset + 8 + size + (size % 2)
      if (i === 0 && image.toString('ascii', offset, offset + 4) === 'ICCP') {
        parts[1][8] |= 32
        parts.splice(2, 0, image.subarray(offset, end))
      }
      offset = end
    }
    if (offset + 8 > image.length) throw Error('Missing WebP bitstream')
    const duration = Math.round(((i + 1) * 1000) / fps) - ms
    parts.push(
      chunk(
        'ANMF',
        Buffer.concat([
          Buffer.alloc(6),
          u24(width - 1),
          u24(height - 1),
          u24(duration),
          Buffer.from([2]),
          image.subarray(offset),
        ]),
      ),
    )
  }
  await mkdir('delivery', { recursive: true })
  await writeFile('delivery/preview.webp', chunk('RIFF', Buffer.concat(parts)))
  console.log(
    'Rendered',
    parts.filter((p) => p.toString('ascii', 0, 4) === 'ANMF').length,
    'frames',
  )
} finally {
  await browser.close()
  await server.close()
}
