import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const server = await preview({ preview: { host: '127.0.0.1', port: 4253 } })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  let loads = 0
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/winter-wind.mp3', (r) => {
    loads++
    return loads === 1 ? r.abort() : r.continue()
  })
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (node, ...args) {
      if (node instanceof AudioDestinationNode) {
        window.analyser = this.context.createAnalyser()
        connect.call(this, window.analyser)
      }
      return connect.call(this, node, ...args)
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) window.bg = this
      else window.noises = (window.noises || 0) + 1
      return start.apply(this, args)
    }
  })
  await p.goto(server.resolvedUrls.local[0])
  await p.waitForFunction(() => document.querySelector('#music').onclick)
  assert.equal(loads, 0)
  await p.tap('#music')
  await p.waitForSelector('#notice:text("音乐加载失败")')
  await p.tap('#music')
  await p.waitForSelector('#music[aria-pressed=true]')
  await p.waitForFunction(() => {
    const pcm = new Float32Array(2048)
    window.analyser.getFloatTimeDomainData(pcm)
    return pcm.some((v) => Math.abs(v) > 0.01)
  })
  assert.equal(await p.evaluate(() => window.bg.loopEnd), 80)
  await p.tap('#toggle')
  await p.waitForFunction(() => window.noises >= 1)
  await p.tap('#toggle')
  await p.waitForFunction(() => window.noises >= 2)
  await p.keyboard.press('ArrowLeft')
  await p.waitForFunction(() => window.noises >= 3)
  const prior = await p.evaluate(() => window.noises)
  await p.locator('#letters button:enabled').first().tap()
  await p.tap('#letter .next')
  await p.tap('#letter .close')
  await p.waitForFunction((prior) => window.noises >= 5 + prior, prior)
  await p.tap('#music')
  await p.waitForFunction(() => window.bg.context.state === 'suspended')
  await p.tap('#music')
  await p.waitForFunction(() => window.bg.context.state === 'running')
  assert.equal(loads, 2)
  await p.tap('#music')
  assert.deepEqual(errors, [])
  console.log(
    'Initial silence, HTTP failure and retry, non-silent output, card cues and pause/resume OK',
  )

  // Render a sample mix through the production cue synthesizer.
  const code = await readFile('src/music.js', 'utf8')
  const mix = await p.evaluate(async (code) => {
    const mod = await import(
      URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    )
    const rate = 44100,
      ctx = new OfflineAudioContext(4, rate * 16, rate)
    const file = await fetch('./winter-wind.mp3')
    const buffer = mod.blendLoop(
      await ctx.decodeAudioData(await file.arrayBuffer()),
    )
    const bed = ctx.createGain()
    // Keep stereo stems separate to measure cues independently of music.
    const merger = ctx.createChannelMerger(4)
    merger.connect(ctx.destination)
    function stem(node, offset) {
      const split = ctx.createChannelSplitter(2)
      node.connect(split)
      split.connect(merger, 0, offset)
      split.connect(merger, 1, offset + 1)
    }
    const duck = ctx.createGain()
    bed.connect(duck)
    stem(duck, 0)
    bed.gain.value = 0.34
    bed.gain.setTargetAtTime(0.14, 12, 0.12)
    bed.gain.setTargetAtTime(0.34, 14.5, 0.35)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.loopEnd = 80
    src.connect(bed)
    src.start(0, 77)
    const output = ctx.createGain()
    output.channelCountMode = 'explicit'
    stem(output, 2)
    const fx = mod.createEffects(ctx, output, duck)
    const events = [
      [1, 'scatter'],
      [3.3, 'gather'],
      [4.97, 'arrival'],
      [5.9, 'rise'],
      [7.14, 'burst'],
      [7.56, 'left'],
      [7.84, 'right'],
      [9.1, 'heart'],
      [10.6, 'palette'],
      [12, 'letter'],
      [13.5, 'page'],
      [14.5, 'close'],
      [15.4, 'turn'],
    ]
    const jobs = events.map(([time, key]) =>
      ctx.suspend(time).then(() => {
        fx.play(key)
        return ctx.resume()
      }),
    )
    const result = await ctx.startRendering()
    await Promise.all(jobs)
    const levels = events.map(([time, name]) => {
      const db = (offset) => {
        let energy = 0
        const samples = rate * 0.25
        for (let ch = offset; ch < offset + 2; ch++) {
          const data = result.getChannelData(ch)
          for (let i = 0; i < samples; i++)
            energy += data[Math.round(time * rate) + i] ** 2
        }
        return Math.round(10 * Math.log10(energy / (2 * samples)))
      }
      return { name, music: db(0), effect: db(2) }
    })
    const pcm = new Int16Array(result.length * 2)
    let peak = 0,
      sum = 0
    for (let c = 0; c < 2; c++) {
      const data = result.getChannelData(c)
      for (let i = 0; i < data.length; i++) {
        data[i] += result.getChannelData(c + 2)[i]
        peak = Math.max(peak, Math.abs(data[i]))
        sum += data[i] * data[i]
        pcm[i * 2 + c] = Math.round(32767 * data[i])
      }
    }
    let str = ''
    const bytes = new Uint8Array(pcm.buffer)
    for (let i = 0; i < bytes.length; i += 16384)
      str += String.fromCharCode(...bytes.subarray(i, i + 16384))
    return { levels, pcm: btoa(str), peak, rms: Math.sqrt(sum / pcm.length) }
  }, code)
  console.table(mix.levels)
  for (const { name, music, effect } of mix.levels) {
    assert.ok(
      Number.isFinite(music) && effect >= music,
      name + ' masked by music',
    )
  }
  console.log('Offline stereo mix', mix.peak, mix.rms)
  assert.ok(mix.peak < 0.98 && mix.rms > 0.005)
  await writeFile(
    join(tmpdir(), 'fangge-winter-mix.pcm'),
    Buffer.from(mix.pcm, 'base64'),
  )
} finally {
  await browser.close()
  await server.close()
}
