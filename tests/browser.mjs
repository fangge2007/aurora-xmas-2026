import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { classify } from '../src/hands.js'

import { preview } from 'vite'

const hand = Array.from({ length: 21 }, (_, i) => ({
  x: i === 5 ? 1 : 0,
  y: 1,
  z: 0,
}))
hand[0].y = 0
hand[4].x = 2
assert.equal(classify(hand), 'fist')
for (const tip of [8, 12, 16, 20]) hand[tip].y = 2
assert.equal(classify(hand), 'open')
hand[4] = hand[8]
assert.equal(classify(hand), 'pinch')
// Closing the palm can bring thumb and index together before the last
// finger has curled. This must still assemble the tree.
const closed = structuredClone(hand)
for (const tip of [8, 12, 16]) closed[tip].y = 0.82
closed[4] = { ...closed[8], z: 0.12 }
assert.equal(classify(closed), 'fist')
const palm = structuredClone(hand)
palm[4] = { x: 2, y: 1, z: 0 }
assert.equal(classify(palm), 'open')
const pinch = structuredClone(palm)
pinch[8].y = 1.06
pinch[4] = { ...pinch[8] }
assert.equal(classify(pinch), 'pinch')
assert.equal(classify(undefined), '')
const victory = structuredClone(palm)
victory[8].x = 0.5
victory[16].y = victory[20].y = 0.8
const pointing = structuredClone(victory)
pointing[12].y = 0.8
const three = structuredClone(victory)
three[16].y = 2
assert.equal(classify(victory), 'heart')
assert.equal(classify(pointing), 'point')
assert.equal(classify(three), 'palette')
const relaxed = structuredClone(pointing)
relaxed[8] = { x: 0.56, y: 1.49, z: 0.02 }
relaxed[4] = { x: 0.94, y: 1.49, z: 0.23 }
assert.equal(classify(relaxed, true), 'pinch')
assert.equal(classify(closed, true), 'fist')
const loosePinch = structuredClone(pinch)
loosePinch[4].x = 0.41
assert.equal(classify(loosePinch), 'pinch')
assert.equal(classify(pointing, true), 'point')
const bent = structuredClone(pointing)
bent[8] = { x: 0.5, y: 1.55, z: 0 }
assert.equal(classify(bent), 'point')
const tucked = structuredClone(bent)
tucked[8] = { x: 0.45, y: 1.32, z: 0 }
tucked[4] = { x: 0.79, y: 1.32, z: 0 }
assert.equal(classify(tucked, true), 'pinch')
const server = await preview({ preview: { host: '127.0.0.1', port: 4242 } })
const url = server.resolvedUrls.local[0]
let browser
const errors = []
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--use-angle=swiftshader',
      // Avoid inconsistent gradient rounding in partially repainted screenshot tiles.
      '--disable-partial-raster',
      '--disable-checker-imaging',
      '--run-all-compositor-stages-before-draw',
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
  async function open(mobile = false, fallback = false, animated = false) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: animated ? 'no-preference' : 'reduce',
    })
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(url))
        errors.push(r.url())
    })
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    p.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('INFO:'))
        errors.push(m.text().slice(0, 160))
    })
    await p.addInitScript((disable) => {
      if (disable) {
        const context = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name.includes('webgl')
            ? null
            : context.call(this, name, ...args)
        }
      }
      const capture = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      )
      window.calls = 0
      // Observe the real WebGL uniforms without adding test hooks to production.
      const gl = WebGL2RenderingContext.prototype
      // Inspect the particle pass before the star can mask zero-alpha output.
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        draw.apply(this, args)
        if (
          args[0] !== this.POINTS ||
          window.spread !== 0 ||
          window.visibleTreePixels !== undefined
        )
          return
        const w = Math.floor(this.drawingBufferWidth / 5)
        const h = Math.floor(this.drawingBufferHeight / 4)
        const pixels = new Uint8Array(w * h * 4)
        this.readPixels(2 * w, h, w, h, this.RGBA, this.UNSIGNED_BYTE, pixels)
        let visible = 0
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 2] > 64 && pixels[i + 3] >= pixels[i + 2]) visible++
        }
        window.visibleTreePixels = visible
      }
      const uniform = gl.getUniformLocation,
        write = gl.uniform1f
      const names = new WeakMap()
      gl.getUniformLocation = function (program, name) {
        const loc = uniform.call(this, program, name)
        if (loc) names.set(loc, name)
        return loc
      }
      gl.uniform1f = function (location, value) {
        const key = names.get(location)
        if (['spread', 'turn', 'heart', 'palette'].includes(key))
          window[key] = value
        return write.call(this, location, value)
      }
      navigator.mediaDevices.getUserMedia = async (options) => {
        window.calls++
        if (window.deny) throw new DOMException('Denied', 'NotAllowedError')
        window.stream = await capture(options)
        return window.stream
      }
    }, fallback)
    await p.goto(url)
    await p.waitForFunction(
      () => document.querySelector('#camera').onclick !== null,
    )
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.evaluate(() => window.calls), 0)
    assert.equal(
      await p.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((r) =>
            /vision_bundle|hand-worker|hand-model|hand.task|wasm/.test(r.name),
          ),
      ),
      false,
    )
    assert.equal(
      await p.evaluate(
        () => !!document.querySelector('canvas').getContext('webgl2'),
      ),
      !fallback,
    )
    if (!animated && !fallback) {
      await p.waitForFunction(() => window.visibleTreePixels !== undefined)
      const visible = await p.evaluate(() => window.visibleTreePixels)
      console.log('visible blue tree pixels:', visible)
      assert.ok(visible > 500, 'Tree body missing in alpha-aware compositors')
    }
    return p
  }
  const p = await open()
  // Wait for the WebGL pass and the composited frame, not just the button label.
  const shot = async (spread = 0) => {
    await p.waitForFunction((expected) => window.spread === expected, spread)
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    )
    return p.screenshot({ clip: { x: 420, y: 190, width: 440, height: 470 } })
  }
  // Allow the mountain bitmap to finish high-quality decoding before comparing the composited page.
  await p.evaluate(async () => {
    const image = new Image()
    image.src = new URL('./landscape.webp', document.baseURI).href
    await image.decode()
  })
  const tree = await shot()
  await p.locator('#letters button:enabled').first().click()
  const titles = new Set()
  for (let i = 0; i < 6; i++) {
    titles.add(await p.innerText('#letter-title'))
    await p.click('#letter .next')
  }
  assert.equal(titles.size, 6)
  await p.keyboard.press('Escape')
  assert.equal(await p.isVisible('#letter'), false)
  await p.evaluate(() => document.activeElement.blur())
  await p.mouse.click(640, 370)
  assert.equal(await p.innerText('#toggle'), '点击聚合')
  const scattered = await shot(1)
  assert.notDeepEqual(tree, scattered)
  await p.mouse.click(640, 370)
  const restored = await shot()
  assert.ok(
    tree.equals(restored),
    'Reassembled tree must match the initial PNG byte for byte',
  )
  await p.mouse.down()
  await p.mouse.move(820, 400, { steps: 6 })
  await p.mouse.up()
  assert.equal(await p.innerText('#toggle'), '点击散开')
  assert.notDeepEqual(tree, await shot())
  await p.click('#music')
  await p.waitForSelector('#music[aria-pressed=true]')
  await p.click('#music')
  await p.waitForSelector('#music[aria-pressed=false]')
  console.log('desktop: rendering, pointer, rotation, audio OK')
  await p.evaluate(() => (window.deny = true))
  await p.click('#camera')
  await p.waitForSelector('#notice:text("权限未授予")')
  await p.click('#toggle')
  assert.equal(await p.innerText('#toggle'), '点击聚合')
  await p.evaluate(() => {
    window.deny = false
    window.workerFrames = 0
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', ({ data }) => {
          if (data.error) window.workerError = data.error
          if (data.landmarks) window.workerFrames++
        })
      }
    }
  })
  await p.click('#camera')
  await p.waitForSelector('#camera:has-text("关闭手势")', { timeout: 30000 })
  await p.waitForTimeout(1100)
  const metrics = await p.evaluate(() => [
    window.workerFrames,
    window.workerError,
  ])
  console.log('Worker responses, error:', metrics)
  assert.ok(metrics[0] > 0 && !metrics[1])
  assert.equal(await p.innerText('#camera'), '关闭手势')
  await p.click('#camera')
  assert.equal(await p.evaluate(() => window.stream.active), false)
  const cached = await p.evaluate(async () => {
    const keys = await caches.keys()
    const k = keys.find((key) => key.startsWith('aurora-hand-'))
    return k ? (await (await caches.open(k)).keys()).length : 0
  })
  console.log('Cached hand assets:', cached)
  assert.ok(cached >= 3)
  await p.click('#camera')
  await p.waitForSelector('#camera:has-text("关闭手势")', { timeout: 15000 })
  await p.click('#camera')
  assert.equal(await p.evaluate(() => window.stream.active), false)
  console.log(
    'camera: permission refusal, MediaPipe with synthetic stream, cache, shutdown OK',
  )
  await p.close()
  for (const fallback of [false, true]) {
    const m = await open(true, fallback)
    await m.locator('#letters button:enabled').first().tap()
    await m.tap('#letter .prev')
    await m.tap('#letter .close')
    await m.touchscreen.tap(170, 370)
    assert.equal(await m.innerText('#toggle'), '点击聚合')
    await m.touchscreen.tap(170, 370)
    const cdp = await m.context().newCDPSession(m)
    for (const [type, x] of [
      ['touchStart', 140],
      ['touchMove', 230],
      ['touchEnd', 0],
    ])
      await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x ? [{ x, y: 420 }] : [],
      })
    assert.equal(await m.innerText('#toggle'), '点击散开')
    await m.tap('#guide')
    await m.waitForSelector('#guide[aria-expanded=true]', { timeout: 1800 })
    await m.tap('[data-play="heart"]')
    const heart = await m.screenshot()
    await m.tap('#guide')
    await m.tap('[data-play="palette"]')
    assert.notDeepEqual(heart, await m.screenshot())
    assert.equal(await m.evaluate(() => window.calls), 0)
    await m.setViewportSize({ width: 844, height: 390 })
    await m.waitForFunction(
      () =>
        document.querySelector('canvas').width >
        document.querySelector('canvas').height,
    )
    await m.close()
  }
  console.log('touch, resize, WebGL fallback OK')
  const a = await open(false, false, true)
  await a.waitForFunction(() => window.spread > 0)
  const initial = await a.screenshot()
  await a.waitForFunction(() => window.spread === 0)
  assert.notDeepEqual(initial, await a.screenshot())
  await a.mouse.click(600, 400)
  await a.waitForFunction(() => window.spread === 1)
  await a.mouse.click(600, 400)
  await a.waitForFunction(() => window.spread === 0)
  // Inject landmarks only in this test. The earlier test loads real MediaPipe.
  await a.evaluate(() => {
    window.Worker = undefined
  })
  await a.route('**/hand-model-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
      export const loadModel = async () => ({
        detectForVideo() {
          const points = window.framesToTest.shift() ?? window.pose
          return { worldLandmarks: points ? [points] : [], landmarks: points ? [points.map((p,i)=>i===8 && window.aimY ? {...p,y:window.aimY}:p)] : [] }
        },
        close() {}
      })
    `,
    }),
  )
  await a.evaluate((pose) => {
    window.pose = pose
    window.framesToTest = []
  }, palm)
  await a.click('#camera')
  await a.waitForFunction(() => window.spread === 1)
  await a.evaluate((pose) => {
    window.pose = pose
  }, pinch)
  await a.waitForSelector('#camera:has-text("捏指")')
  assert.equal(await a.innerText('#toggle'), '点击聚合')
  await a.evaluate((pose) => {
    window.pose = null
    window.framesToTest = [pose, null, pose]
  }, closed)
  await a.waitForFunction(() => window.spread === 0)
  assert.equal(await a.innerText('#toggle'), '点击散开')
  const pose = (points) =>
    a.evaluate((p) => {
      window.pose = p
    }, points)
  await pose(victory)
  await a.waitForFunction(() => window.heart === 1)
  await pose(three)
  await a.waitForFunction(() => window.palette === 1)
  await pose(pointing)
  await a.waitForSelector('#camera:has-text("旋转")')
  const startTurn = await a.evaluate(() => window.turn)
  await a.evaluate(() => {
    window.angles = []
    function measure() {
      window.angles.push(window.turn)
      if (window.angles.length < 100) requestAnimationFrame(measure)
    }
    measure()
    window.pose[8].x -= 0.14
  })
  await a.waitForFunction((t) => window.turn > t + 0.6, startTurn)
  const samples = await a.evaluate(() => window.angles)
  const increments = samples.slice(1).map((n, i) => n - samples[i])
  console.log(
    'rotation samples',
    increments.map((x) => x.toFixed(3)),
  )
  assert.ok(increments.filter((x) => x > 0.001).length >= 2)
  assert.ok(Math.max(...increments) < 0.42)
  // Small steps and a reversal should track without snapping or drifting.
  await a.waitForFunction((t) => window.turn > t + 0.8, startTurn)
  const peak = await a.evaluate(() => {
    window.framesToTest = Array.from({ length: 12 }, (_, i) => {
      const points = structuredClone(window.pose)
      points[8].x += 0.006 * (i + 1)
      return points
    })
    window.pose = window.framesToTest.at(-1)
    return window.turn
  })
  await a.waitForFunction((t) => window.turn < t - 0.31, peak)
  console.log('slow reverse movement OK')
  await pose(closed)
  await a.waitForFunction(() => window.heart === 0 && window.spread === 0)
  console.log('V → color → point and move → fist OK')
  await a.evaluate(() => (window.aimY = 0.26))
  await pose(pointing)
  await a.waitForSelector('#letters .chosen')
  const first = await a.getAttribute('#letters .chosen', 'aria-label')
  await a.evaluate(() => (window.aimY = 0.69))
  await a.waitForFunction(
    (title) =>
      document.querySelector('#letters .chosen') &&
      document.querySelector('#letters .chosen').ariaLabel !== title,
    first,
  )
  const second = await a.getAttribute('#letters .chosen', 'aria-label')
  assert.notEqual(first, second)
  // Closing the index moves the tip away from its original aiming position.
  await a.evaluate(() => (window.aimY = 0.59))
  await a.waitForTimeout(130)
  assert.equal(
    await a.getAttribute('#letters .chosen', 'aria-label', { timeout: 500 }),
    second,
  )
  await a.evaluate((p) => {
    window.framesToTest = [p]
    window.pose = null
  }, relaxed)
  await a.waitForSelector('#letter[open]')
  const title = await a.innerText('#letter-title')
  assert.ok(second.includes(title))
  await pose(relaxed)
  await a.waitForTimeout(350)
  assert.equal(await a.innerText('#letter-title'), title)
  await pose(palm)
  await a.waitForFunction(
    (t) => document.querySelector('#letter-title').innerText !== t,
    title,
  )
  await pose(closed)
  await a.waitForSelector('#letter', { state: 'hidden' })
  assert.equal(await a.evaluate(() => window.spread), 0)
  console.log('card aim, pinch, next and close OK')
  // Holding a slightly bent index can open a card without a pinch.
  await pose(bent)
  await a.waitForSelector('#letters .chosen', { timeout: 2500 })
  await pose(null)
  await a.waitForTimeout(1200)
  assert.equal(await a.isVisible('#letter'), false)
  await pose(bent)
  await a.waitForSelector('#letter[open]', { timeout: 3500 })
  await pose(closed)
  await a.waitForSelector('#letter', { state: 'hidden' })
  await pose(bent)
  await a.waitForSelector('#letters .chosen')
  await pose(tucked)
  await a.waitForSelector('#letter[open]', { timeout: 950 })
  await a.waitForTimeout(400)
  assert.equal(await a.isVisible('#letter'), true)
  await pose(closed)
  await a.waitForSelector('#letter', { state: 'hidden' })
  console.log('bent index, lost tracking, hold to read and tucked pinch OK')
  await a.click('#camera')
  console.log('open → pinch → closed with dropped frame: tree restored')
  assert.deepEqual(errors, [])
  console.log('animation, local requests OK')
} finally {
  await browser?.close()
  await server.close()
}
