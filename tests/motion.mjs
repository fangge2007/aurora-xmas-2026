import { preview } from 'vite'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const server = await preview({ preview: { host: '127.0.0.1', port: 4244 } })
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  for (const width of [960, 390]) {
    const p = await b.newPage({
      viewport: { width, height: width === 960 ? 660 : 844 },
      hasTouch: width === 390,
    })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.addInitScript(() => {
      let next,
        clock = 100
      const gl = WebGL2RenderingContext.prototype
      const names = new WeakMap()
      const loc = gl.getUniformLocation,
        send = gl.uniform1f
      gl.getUniformLocation = function (program, name) {
        const place = loc.call(this, program, name)
        if (place) names.set(place, name)
        return place
      }
      gl.uniform1f = function (place, value) {
        if (names.get(place) === 'pulse') window.lastPulse = value
        if (names.get(place) === 'gust') window.lastGust = value
        return send.call(this, place, value)
      }
      window.requestAnimationFrame = (cb) => {
        next = cb
        return 1
      }
      window.step = (n) => {
        for (let i = 0; i < n; i++) next((clock += 66))
      }
    })
    await p.goto(server.resolvedUrls.local[0])
    await p.waitForFunction(
      () => !!document.querySelector('#guide').onclick,
      null,
      { polling: 50 },
    )
    await p.evaluate(() => document.fonts.ready)
    async function shot(n, id) {
      await p.evaluate((n) => {
        document.activeElement.blur()
        window.step(n)
      }, n)
      return p.screenshot({ path: tmpdir() + '/' + id + width + '.png' })
    }
    const play = async (name) =>
      p.evaluate((name) => {
        document.querySelector('#guide').click()
        document.querySelector('[data-play=' + name + ']').click()
      }, name)
    const mid = await shot(14, 'swirl')
    const tree = await shot(20, 'tree')
    // Click the projected star directly rather than using a menu shortcut.
    const height = width === 960 ? 660 : 844
    const starY =
      height * (width === 960 ? 0.527 - 0.51 * 0.532 : 0.516 - 0.45 * 0.532)
    await p.mouse.click(width / 2, starY)
    assert.equal(await p.innerText('#toggle'), '点击散开')
    const wave = await shot(10, 'wave')
    assert.ok(await p.evaluate(() => window.lastPulse > 0.4))
    const burst = await shot(13, 'burst')
    await shot(11, 'finale')
    await play('open')
    const disk = await shot(30, 'galaxy')
    await play('heart')
    const heart = await shot(30, 'love')
    await p.mouse.move(width / 2 + 60, height * 0.5, { steps: 4 })
    await p.evaluate(() => window.step(2))
    assert.ok(await p.evaluate(() => window.lastGust > 0.05))
    assert.deepEqual(errors, [])
    for (const pic of [mid, wave, burst, disk, heart])
      assert.notDeepEqual(tree, pic)
    console.log('Motion frames OK', width)
    await p.close()
  }
} finally {
  await b.close()
  await server.close()
}
