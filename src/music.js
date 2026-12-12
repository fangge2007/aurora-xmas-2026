// Winter Wind by wipics, CC0. The last 1.79s include release and encoder padding.
const loopSeconds = 80
export function blendLoop(buffer) {
  const end = Math.round(loopSeconds * buffer.sampleRate)
  if (buffer.length < end) throw new Error('Incomplete Winter Wind audio')
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const pcm = buffer.getChannelData(channel)
    const tail = Math.min(
      pcm.length - end,
      Math.floor(0.24 * buffer.sampleRate),
    )
    for (let i = 0; i < tail; i++) {
      const phase = i / tail
      pcm[i] =
        pcm[end + i] * (1 - phase) ** 2 + pcm[i] * Math.min(1, phase * 18)
    }
  }
  return buffer
}

const musicUrl = () => `${import.meta.env.BASE_URL}winter-wind.mp3`

function createWeChatMusic() {
  let audio, ctx, effects
  let generation = 0
  function enable(on) {
    const id = ++generation
    if (!on) {
      audio?.pause()
      effects?.disconnect()
      effects = null
      ctx?.suspend().catch(() => {})
      return
    }
    if (!audio) {
      audio = new Audio(musicUrl())
      audio.loop = true
      audio.volume = 0.34
    }
    // Start native playback within the button click, even if Web Audio stalls.
    if (audio.error) audio.load()
    const started = audio.play()
    const Context = window.AudioContext || window.webkitAudioContext
    if (Context) {
      try {
        ctx ??= new Context()
        ctx
          .resume()
          .then(() => {
            if (id === generation)
              effects ??= createEffects(ctx, ctx.destination)
          })
          .catch(() => {})
      } catch {
        // The music element can still play if the audio context is unavailable.
      }
    }
    return started
  }
  function cue(name) {
    if (!audio || audio.paused) return
    if (name === 'letter' || name === 'close')
      audio.volume = name === 'letter' ? 0.14 : 0.34
    if (ctx?.state === 'running') effects?.play(name)
  }
  return { enable, cue }
}

export function createMusic() {
  if (/MicroMessenger/i.test(navigator.userAgent)) return createWeChatMusic()
  let ctx, source, master, bed, duck, effects, loading, fadeTimer
  let playing = false,
    generation = 0,
    reading = false
  async function load() {
    const response = await fetch(musicUrl())
    if (!response.ok) throw new Error('Music unavailable')
    const buffer = blendLoop(
      await ctx.decodeAudioData(await response.arrayBuffer()),
    )
    source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopEnd = loopSeconds
    source.connect(bed)
    source.start()
  }
  async function enable(on) {
    const id = ++generation
    clearTimeout(fadeTimer)
    playing = false
    if (!on) {
      if (!ctx) return
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.025)
      fadeTimer = setTimeout(() => {
        if (id !== generation) return
        effects?.disconnect()
        effects = null
        ctx.suspend().catch(() => {})
      }, 150)
      return
    }
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext
      ctx = new Context({ latencyHint: 'interactive' })
      master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.destination)
      bed = ctx.createGain()
      bed.gain.value = reading ? 0.14 : 0.34
      duck = ctx.createGain()
      bed.connect(duck).connect(master)
    }
    // Resume within the click handler, before requesting the local recording.
    await ctx.resume()
    if (id !== generation) return
    if (!source) {
      loading ??= load().finally(() => {
        loading = null
      })
      await loading
    }
    if (id !== generation) return
    effects?.disconnect()
    duck.gain.cancelScheduledValues(ctx.currentTime)
    duck.gain.setValueAtTime(1, ctx.currentTime)
    effects = createEffects(ctx, master, duck)
    playing = true
    master.gain.setTargetAtTime(1, ctx.currentTime, 0.13)
  }
  function cue(name) {
    if (name === 'letter' || name === 'close') {
      reading = name === 'letter'
      if (bed)
        bed.gain.setTargetAtTime(
          reading ? 0.14 : 0.34,
          ctx.currentTime,
          reading ? 0.12 : 0.35,
        )
    }
    if (playing && ctx.state === 'running') effects.play(name)
  }
  return { enable, cue }
}

// All pitched cues draw from the same D-major pentatonic collection.
// A single filtered noise buffer provides air, paper and distant bursts.
export function createEffects(ctx, output, duck) {
  const bus = ctx.createGain()
  bus.gain.value = 4.6
  bus.connect(output)
  // A quiet, filtered echo leaves room for the next note and the score.
  const echo = ctx.createDelay(1)
  echo.delayTime.value = 0.224
  const damp = ctx.createBiquadFilter()
  damp.frequency.value = 2900
  const wet = ctx.createGain()
  wet.gain.value = 0.18
  bus.connect(echo).connect(damp).connect(wet).connect(output)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const recent = new Map()
  function envelope(node, at, attack, life, volume, pan) {
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0, at)
    amp.gain.linearRampToValueAtTime(volume, at + attack)
    amp.gain.exponentialRampToValueAtTime(0.00001, at + life)
    node.connect(amp)
    if (pan && ctx.createStereoPanner) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      amp.connect(stereo).connect(bus)
    } else amp.connect(bus)
  }
  function glass(note, at, level, pan, life = 1.45) {
    const hz = 440 * 2 ** ((note - 69) / 12)
    for (const [ratio, weight, duration] of [
      [1, 1, 1],
      [2.003, 0.19, 0.68],
      [3.98, 0.045, 0.28],
    ]) {
      const tone = ctx.createOscillator()
      tone.frequency.value = hz * ratio
      envelope(tone, at, 0.012, life * duration, level * weight, pan)
      tone.start(at)
      tone.stop(at + life * duration + 0.01)
    }
  }
  function air(at, from, to, level, life, pan, attack = 0.02) {
    const wind = ctx.createBufferSource()
    wind.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + life)
    wind.connect(filter)
    envelope(filter, at, attack, life, level, pan)
    wind.start(at, Math.random() * 0.2)
    wind.stop(at + life + 0.01)
  }
  function play(name) {
    const now = ctx.currentTime
    if (now - (recent.get(name) ?? -1) < 0.24) return
    recent.set(name, now)
    // Separate from the reading level so repeated cues never undo card ambience.
    if (duck) {
      const gain = duck.gain
      gain.cancelScheduledValues(now)
      gain.setTargetAtTime(0.54, now, 0.023)
      gain.setTargetAtTime(
        1,
        now + (name === 'close' || name === 'page' ? 0.18 : 0.38),
        0.21,
      )
    }
    const run = (notes, step, level) =>
      notes.forEach((note, i) =>
        glass(
          note,
          now + i * step,
          level * (1 - 0.1 * i),
          i % 2 ? 0.32 : -0.32,
        ),
      )
    switch (name) {
      case 'turn':
        air(now, 900, 2800, 0.052, 0.62, 0, 0.09)
        glass(86, now, 0.034, 0.24, 0.85)
        break
      case 'scatter':
        air(now, 470, 2700, 0.095, 1.45, 0, 0.29)
        run([86, 81, 78, 74], 0.105, 0.037)
        break
      case 'gather':
        air(now, 270, 1900, 0.09, 1.55, 0, 0.44)
        run([62, 69, 74, 78], 0.19, 0.04)
        break
      case 'arrival':
        run([81, 86], 0.085, 0.046)
        break
      case 'heart':
        run([66, 71, 78, 83], 0.14, 0.043)
        break
      case 'palette':
        run([78, 83, 88], 0.08, 0.03)
        break
      case 'rise':
        air(now, 360, 3500, 0.11, 1.45, 0, 0.48)
        run([74, 76, 78, 81, 86], 0.172, 0.032)
        break
      case 'burst':
      case 'left':
      case 'right': {
        const pan = name === 'left' ? -0.64 : name === 'right' ? 0.64 : 0
        air(now, 220, 65, 0.26, 0.93, pan)
        air(now, 4300, 950, 0.047, 0.57, pan)
        for (let i = 0; i < 8; i++)
          air(
            now + 0.07 + Math.random() * 0.45,
            5200,
            2400,
            0.024,
            0.075,
            pan,
            0.003,
          )
        glass(pan < 0 ? 81 : pan > 0 ? 86 : 78, now + 0.04, 0.038, pan, 1.6)
        break
      }
      case 'letter':
        air(now, 2000, 620, 0.055, 0.47, 0, 0.085)
        run([74, 81, 83], 0.115, 0.034)
        break
      case 'page':
      case 'close':
        air(now, 1100, 3000, 0.105, 0.28, -0.2, 0.035)
        air(now + 0.085, 2500, 820, 0.085, 0.21, 0.18)
        glass(name === 'page' ? 81 : 74, now + 0.035, 0.029, 0, 0.82)
        break
    }
  }
  return {
    play,
    disconnect: () => {
      bus.disconnect()
      wet.disconnect()
    },
  }
}
