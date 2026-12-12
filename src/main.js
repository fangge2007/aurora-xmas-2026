import './style.css'
import { createCards } from './cards.js'
import { createMusic } from './music'
import { setupHands } from './hands'

document.documentElement.style.setProperty(
  '--landscape',
  `url('${import.meta.env.BASE_URL}landscape.webp')`,
)

const get = (id) => document.getElementById(id)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let timer
function notice(message) {
  clearTimeout(timer)
  get('notice').textContent = message
  get('notice').hidden = false
  timer = setTimeout(() => (get('notice').hidden = true), 4200)
}
const music = createMusic()
const sound = get('music')
let soundRequest = 0
async function setSound(on) {
  const id = ++soundRequest
  sound.setAttribute('aria-busy', String(on))
  sound.ariaLabel = sound.title = on ? '正在加载，点击取消' : '播放音乐和音效'
  sound.ariaPressed = 'false'
  try {
    await music.enable(on)
    if (id !== soundRequest) return
    sound.ariaPressed = String(on)
    if (on) sound.ariaLabel = sound.title = '暂停音乐和音效 · Winter Wind'
  } catch (error) {
    if (id !== soundRequest) return
    await music.enable(false)
    sound.ariaLabel = sound.title = '重试播放音乐和音效'
    notice(
      error?.name === 'NotAllowedError'
        ? '浏览器阻止了声音。可重试，或通过右上角菜单在浏览器打开'
        : '音乐加载失败，可点击左上角重试',
    )
  } finally {
    if (id === soundRequest) sound.removeAttribute('aria-busy')
  }
}
sound.onclick = () =>
  setSound(sound.ariaPressed !== 'true' && !sound.hasAttribute('aria-busy'))

let canvas = get('art'),
  view
const low =
  matchMedia('(pointer:coarse)').matches ||
  navigator.hardwareConcurrency <= 4 ||
  navigator.deviceMemory <= 4
try {
  view = (await import('./scene')).scene(canvas, low)
} catch (error) {
  console.warn('WebGL unavailable', error)
  const next = canvas.cloneNode()
  canvas.replaceWith(next)
  canvas = next
  view = (await import('./fallback')).fallback(canvas)
  notice('已切换到轻量粒子模式')
}
const cards = createCards(!canvas.getContext('webgl2'), music.cue)
let love = 0
const state = {
  arrival: 0,
  heart: 0,
  palette: 0,
  fromPalette: 0,
  wash: 1,
  windX: 0,
  windY: 0,
  gust: 0,
  spread: motion.matches ? 0 : 1,
  time: 0,
  turn: 0,
  pulse: 0,
}
let target = 0,
  velocity = 0,
  pointer,
  frame,
  last,
  frames = 0,
  elapsed = 0
let active = true
const wind = { x: 0, y: 0, force: 0 }
let pendingTurn = 0
let landing = 0
function request() {
  if (!frame && active) frame = requestAnimationFrame(draw)
}
function draw(now) {
  frame = 0
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016
  last = now
  if (motion.matches) {
    state.arrival = landing = 0
    state.wash = 1
    state.gust = 0
    state.heart = love
    state.spread = target
    velocity = 0
  } else {
    elapsed += dt
    if (++frames >= 70) {
      if (frames / elapsed < 30) view.reduce()
      elapsed = frames = 0
    }
    state.time += dt
    state.wash = Math.min(1, state.wash + dt * 1.05)
    const follow = 1 - Math.exp(-dt * 14)
    state.windX += (wind.x - state.windX) * follow
    state.windY += (wind.y - state.windY) * follow
    state.gust += (wind.force - state.gust) * follow
    wind.force *= Math.exp(-dt * 3.8)
    state.heart +=
      Math.sign(love - state.heart) *
      Math.min(Math.abs(love - state.heart), dt * 1.05)
    const previousSpread = state.spread
    state.spread +=
      Math.sign(target - state.spread) *
      Math.min(Math.abs(target - state.spread), dt * 0.54)
    if (previousSpread > 0.09 && state.spread <= 0.09 && !love) {
      landing = 1
      music.cue('arrival')
    }
    landing = Math.max(0, landing - dt * 0.88)
    state.arrival =
      Math.sin(Math.PI * landing ** 3) * (1 - state.heart) * (1 - state.spread)
    if (!pointer) {
      // Consume camera movement at display cadence, independently of the model.
      const step = pendingTurn * (1 - Math.exp(-Math.min(dt, 0.04) / 0.066))
      pendingTurn -= step
      if (Math.abs(pendingTurn) < 0.0001) pendingTurn = 0
      state.turn +=
        step +
        dt * (0.054 * (cards.hasSelection() ? 0 : 1 - state.heart) + velocity)
      velocity *= Math.exp(-5 * dt)
    }
    if (state.pulse) {
      const before = state.pulse
      state.pulse += dt * 0.79
      // Match the three launch times in trails.js, even on slower screens.
      if (before < 0.98 && state.pulse >= 0.98) music.cue('burst')
      if (before < 1.31 && state.pulse >= 1.31) music.cue('left')
      if (before < 1.53 && state.pulse >= 1.53) music.cue('right')
      if (state.pulse >= 2.55) state.pulse = 0
    }
    request()
  }
  view.draw(state)
  cards.draw(state)
}
function scatter(value, asHeart = false) {
  if (Number(value) !== target || Number(asHeart) !== love) {
    music.cue(asHeart ? 'heart' : value ? 'scatter' : 'gather')
  }
  love = Number(asHeart)
  target = Number(value)
  get('toggle').ariaPressed = String(value)
  get('toggle').querySelector('span').textContent = value
    ? '点击聚合'
    : '点击散开'
  request()
}
get('toggle').onclick = () => scatter(!target)
const main = document.querySelector('main')
let lastTurnSound = -Infinity
let turnDistance = 0
let lastMovement = -Infinity
function soundTurn(delta) {
  const now = performance.now()
  if (now - lastMovement > 300) turnDistance = 0
  lastMovement = now
  turnDistance += delta
  if (Math.abs(turnDistance) > 0.14 && now - lastTurnSound > 950) {
    lastTurnSound = now
    turnDistance = 0
    music.cue('turn')
  }
}
main.onpointerdown = (e) => {
  if (
    !e.isPrimary ||
    e.button !== 0 ||
    e.target.closest('button,#notice,#plays,#letter')
  )
    return
  pointer = { x: e.clientX, y: e.clientY, last: e.clientX, id: e.pointerId }
  pendingTurn = 0
  main.setPointerCapture(e.pointerId)
  velocity = 0
}
main.onpointermove = (e) => {
  if (
    e.isPrimary &&
    !motion.matches &&
    e.target.closest('canvas,main') &&
    !e.target.closest('button,dialog,aside')
  ) {
    wind.x = (e.clientX - innerWidth * 0.5) / innerHeight
    wind.y = 0.5 - e.clientY / innerHeight
    if (state.gust < 0.01) {
      state.windX = wind.x
      state.windY = wind.y
    }
    wind.force = Math.min(
      1,
      wind.force + 0.1 + 0.055 * Math.hypot(e.movementX, e.movementY),
    )
  }
  if (pointer?.id !== e.pointerId) return
  if (Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 6)
    pointer.moved = true
  if (pointer.moved) {
    const delta =
      ((e.clientX - pointer.last) * 5) / Math.min(innerHeight, innerWidth)
    state.turn += delta
    soundTurn(delta)
    velocity = Math.max(-3, Math.min(3, delta * 35))
    pointer.last = e.clientX
    request()
  }
}
main.onpointerup = (e) => {
  if (pointer?.id !== e.pointerId) return
  if (!pointer.moved) {
    const aspect = innerWidth / innerHeight
    const scale = Math.min(aspect <= 1 ? 0.45 : 0.51, aspect * 1.07)
    const y = innerHeight * ((aspect <= 1 ? 0.516 : 0.527) - scale * 0.532)
    const onStar =
      Math.hypot(e.clientX - innerWidth / 2, e.clientY - y) <
      Math.max(22, innerHeight * 0.036)
    if (onStar && state.spread < 0.12 && state.heart < 0.12) play('pinch')
    else scatter(!target)
  }
  pointer = null
}
main.onlostpointercapture = (e) => {
  if (pointer?.id === e.pointerId) pointer = null
}
window.onkeydown = (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    soundTurn(e.key === 'ArrowLeft' ? -0.22 : 0.22)
    state.turn += e.key === 'ArrowLeft' ? -0.22 : 0.22
    request()
  }
}
function play(gesture, delta) {
  if (gesture === 'aim') {
    if (plays.hidden && !pointer) {
      cards.aim(delta)
      if (cards.hasSelection()) {
        pendingTurn = velocity = 0
        get('notice').hidden = true
      }
    }
    return
  }
  if (gesture === 'reset') {
    cards.clear()
    return
  }
  if (cards.gesture(gesture)) {
    showGuide(false)
    return
  }
  if (gesture === 'point') {
    if (pointer || (delta !== undefined && cards.hasSelection())) return
    soundTurn(delta ?? Math.PI / 4)
    if (delta === undefined || motion.matches)
      state.turn += delta ?? Math.PI / 4
    else pendingTurn += delta
    velocity = 0
  } else if (gesture === 'palette') {
    music.cue('palette')
    state.fromPalette = state.palette
    state.wash = 0
    state.palette = (state.palette + 1) % 3
  } else if (gesture === 'heart') {
    pendingTurn = velocity = state.turn = 0
    scatter(false, true)
  } else if (gesture === 'pinch') {
    music.cue('rise')
    if (motion.matches) notice('愿你常有欢喜。')
    else state.pulse = 0.01
  } else scatter(gesture === 'open')
  request()
}
const guide = get('guide')
const plays = get('plays')
function showGuide(visible) {
  plays.hidden = !visible
  guide.setAttribute('aria-expanded', String(visible))
  if (visible) {
    cards.clear()
    get('notice').hidden = true
  }
}
guide.onclick = () => showGuide(plays.hidden)
// Chromium may suppress a synthetic click immediately after a touch drag.
// Dispatch once on a stationary tap and cancel the delayed compatibility click.
let tap
guide.addEventListener(
  'touchstart',
  (e) => {
    tap = e.touches.length === 1 ? e.touches[0] : null
  },
  { passive: true },
)
guide.addEventListener(
  'touchend',
  (e) => {
    const end = e.changedTouches[0]
    if (
      tap &&
      e.cancelable &&
      Math.hypot(tap.clientX - end.clientX, tap.clientY - end.clientY) < 8
    ) {
      e.preventDefault()
      guide.click()
    }
    tap = null
  },
  { passive: false },
)
plays.onclick = (e) => {
  const button = e.target.closest('button')
  if (!button) return
  showGuide(false)
  guide.focus({ preventScroll: true })
  play(button.dataset.play)
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!plays.hidden && !e.target.closest('#guide,#plays')) {
      showGuide(false)
      if (!e.target.closest('button')) e.stopPropagation()
    }
  },
  true,
)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !plays.hidden) {
    showGuide(false)
    guide.focus()
  }
})
const stop = setupHands(get('camera'), notice, play, cards.hasSelection)
function pause() {
  cards.clear()
  pendingTurn = 0
  active = false
  cancelAnimationFrame(frame)
  frame = last = 0
  pointer = null
}
function resume() {
  if (document.hidden) return
  active = true
  request()
}
window.addEventListener('blur', pause)
window.addEventListener('focus', resume)
document.onvisibilitychange = () => {
  if (document.hidden) {
    setSound(false)
    pause()
    stop()
  } else resume()
}
window.onpagehide = (e) => {
  pause()
  stop()
  setSound(false)
  if (!e.persisted) view.dispose()
}
window.onpageshow = resume
window.onresize = () => {
  view.resize()
  request()
}
motion.onchange = () => {
  pendingTurn = 0
  state.pulse = 0
  request()
}
canvas.addEventListener('webglcontextrestored', () => {
  view.resize()
  request()
})
request()
