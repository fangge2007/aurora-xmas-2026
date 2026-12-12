import './cards.css'

// Height, azimuth and tilt describe each envelope's attachment to the tree.
const letters = [
  [0.27, 2.36, -10, '暖意', '愿你晚归时，窗里有灯，\n桌上有一碗冒着热气的汤。'],
  [0.135, 0.58, 9, '欢喜', '愿你常常因为一件小事，\n就忍不住笑出声来。'],
  [0.006, 4.45, -7, '勇气', '愿你有勇气走向喜欢的生活，\n也有底气偶尔停一停。'],
  [
    -0.13,
    2.35,
    8,
    '相逢',
    '愿那些说过的「下次见」，\n都能变成一次久违的拥抱。',
  ],
  [-0.265, 0.78, -9, '好梦', '把今天的烦恼留给落雪，\n今晚，愿你睡个好觉。'],
  [-0.39, 5.42, 6, '心愿', '愿你悄悄许下的心愿，\n在新的一年里慢慢开花。'],
]

const selectionMs = 1800
const holdMs = 1050
export function createCards(flat, cue) {
  const layer = document.getElementById('letters')
  const dialog = document.getElementById('letter')
  const hint = document.getElementById('aim')
  let dwell
  let index = 0,
    selected = null,
    timeout,
    lastAim = 0
  const cards = letters.map(([y, angle, tilt, title], i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', '打开贺卡 · ' + title)
    button.setAttribute('aria-haspopup', 'dialog')
    button.style.setProperty('--tilt', tilt + 'deg')
    button.innerHTML = '<span aria-hidden="true"></span>'
    button.onclick = () => read(i)
    layer.append(button)
    return { button, y, angle, r: 0.024 + (0.5 - y) * 0.32, i }
  })
  function clear() {
    dwell = null
    clearTimeout(timeout)
    selected?.button.classList.remove('chosen')
    selected = null
    hint.hidden = true
  }
  function read(i) {
    clear()
    index = (i + letters.length) % letters.length
    const [, , , title, message] = letters[index]
    dialog.querySelector('h2').textContent = title
    dialog.querySelector('p').textContent = message
    dialog.querySelector('output').textContent = '0' + (index + 1) + ' / 06'
    const opening = !dialog.open
    if (opening) dialog.showModal()
    cue(opening ? 'letter' : 'page')
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const content = dialog.querySelector('[aria-live]')
    content.getAnimations().forEach((a) => a.cancel())
    if (opening) {
      // Animate from the actual projected ornament, including a rotated tree.
      const rect = cards[index].button.getBoundingClientRect()
      const dx = rect.x + rect.width / 2 - innerWidth / 2,
        dy = rect.y + rect.height / 2 - innerHeight / 2
      dialog.getAnimations().forEach((a) => a.cancel())
      dialog.animate(
        [
          {
            transform:
              'translate(' + dx + 'px,' + dy + 'px) scale(.065) rotate(-12deg)',
            opacity: 0.2,
          },
          {
            transform:
              'translate(' +
              dx * 0.25 +
              'px,' +
              dy * 0.25 +
              'px) scale(.62) rotate(3deg)',
            opacity: 1,
            offset: 0.43,
          },
          { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
        ],
        { duration: 570, easing: 'cubic-bezier(.19,.78,.23,1)' },
      )
    }
    content.animate(
      [
        {
          opacity: 0,
          transform: 'perspective(450px) rotateX(-24deg) translateY(15px)',
        },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 420,
        delay: opening ? 160 : 0,
        fill: 'backwards',
        easing: 'ease-out',
      },
    )
  }
  dialog.onclose = () => cue('close')
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.querySelector('.prev').onclick = () => read(index - 1)
  dialog.querySelector('.next').onclick = () => read(index + 1)
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close()
  }
  dialog.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.stopPropagation()
      read(index + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  }
  function draw({ turn, spread, heart }) {
    const w = innerWidth,
      h = innerHeight
    const scale = Math.min(w * 1.07, h * (w <= h ? 0.45 : 0.51))
    const base = h * (flat ? 0.52 : w <= h ? 0.516 : 0.527)

    const visibility = Math.max(0, 1 - 4 * Math.max(spread, heart))
    if (!visibility && (selected || dwell)) clear()
    if (layer.hidden !== !visibility) layer.hidden = !visibility
    if (!visibility) return
    for (const card of cards) {
      const a = card.angle + turn
      const depth = Math.sin(a)
      const perspective = flat ? 1 : 4 / (4 - card.r * depth)
      const dx = scale * card.r * Math.cos(a) * perspective
      card.offset = -card.y * perspective
      const dy = base + scale * card.offset
      // Fade envelopes on the far side; leave the front three easy to tap.
      const opacity = visibility * Math.max(0, Math.min(1, (depth + 0.26) * 2))
      card.visible = opacity > 0.45
      const el = card.button
      if (el.disabled === card.visible) el.disabled = !card.visible
      el.style.opacity = opacity
      el.style.transform =
        'translate3d(' +
        dx +
        'px,' +
        dy +
        'px,0) translate(-50%,-50%) scale(' +
        perspective +
        ')'
      if (!card.visible && card === selected) clear()
    }
  }
  function aim({ x, y }) {
    if (dialog.open || layer.hidden || !Number.isFinite(y)) return
    const offset = (y - 0.45) * 1.45
    const distance = (c) => Math.abs(c.offset - offset)
    const best = cards
      .filter((c) => c.visible)
      .sort((a, b) => distance(a) - distance(b))[0]
    // Reveal only after the pointing hand stops, never during a swipe.
    if (!best) return clear()
    // A pinch pulls the fingertip off the target. Keep the last selection
    // until another stable aim replaces it or its original timeout expires.
    if (y < 0 || y > 1) {
      dwell = null
      return
    }
    const now = performance.now()
    if (
      !dwell ||
      Math.abs(x - dwell.x) > 0.065 ||
      Math.abs(y - dwell.y) > 0.06 ||
      now - dwell.last > 250
    ) {
      if (selected && Math.abs(x - dwell?.x) > 0.065) clear()
      selected?.button.style.setProperty('--progress', '0deg')
      dwell = { x, y, since: now, last: now, started: null }
      return
    }
    dwell.last = now
    if (now - dwell.since < 160) return
    if (!selected || distance(best) + 0.035 < distance(selected)) {
      selected?.button.classList.remove('chosen')
      selected = best
      selected.button.classList.add('chosen')
      dwell.started = now
      hint.textContent = letters[best.i][3] + ' · 捏指或停留拆开'
      hint.hidden = false
    }
    // Only live, steady pointing samples advance the ring. Losing the
    // hand may leave a pinch target, but cannot open a card by itself.
    dwell.started ??= now
    const progress = (now - dwell.started) / holdMs
    selected.button.style.setProperty(
      '--progress',
      Math.min(1, progress) * 360 + 'deg',
    )
    if (progress >= 1) return read(selected.i)
    lastAim = now
    clearTimeout(timeout)
    timeout = setTimeout(clear, selectionMs)
  }
  function gesture(name) {
    if (dialog.open) {
      if (name === 'open' || name === 'pinch') read(index + 1)
      if (name === 'fist') dialog.close()
      return true
    }
    if (
      name === 'pinch' &&
      selected &&
      performance.now() - lastAim < selectionMs
    ) {
      read(selected.i)
      return true
    }
    if (name !== 'point') clear()
    return false
  }
  return { draw, aim, gesture, clear, hasSelection: () => !!selected }
}
