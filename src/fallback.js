import { particles } from './particles'
export function fallback(canvas) {
  const ctx = canvas.getContext('2d')
  const { position, destination, tint, info, valentine } = particles(6500)
  const colors = tint.map((_, i) =>
    i % 3
      ? ''
      : 'rgb(' + tint.slice(i, i + 3).map((c) => Math.round(c * 255)) + ')',
  )
  const palettes = [
    colors,
    ...['#bf88ff', '#ffbb68'].map((color) =>
      colors.map((base, i) =>
        tint[i + 2] > tint[i] && info[i + 1] < 2 ? color : base,
      ),
    ),
  ]
  function resize() {
    canvas.width = canvas.clientWidth
    canvas.height = canvas.clientHeight
  }
  resize()
  return {
    resize,
    reduce() {},
    dispose() {},
    draw({ turn, spread, time, pulse, heart, palette }) {
      const w = canvas.width,
        h = canvas.height
      const s = Math.min(w * 1.07, h * (w <= h ? 0.45 : 0.51))
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      const c = Math.cos(turn),
        d = Math.sin(turn)
      const morph = (i) => position[i] * (1 - heart) + valentine[i] * heart
      for (let i = 0; i < info.length; i += 3) {
        const t = info[i + 1] < 2 ? spread : 0
        const x =
          (info[i + 1] < 2 ? morph(i) : position[i]) * (1 - t) +
          destination[i] * t
        const y =
          (info[i + 1] < 2 ? morph(i + 1) : position[i + 1]) * (1 - t) +
          destination[i + 1] * t
        const z =
          (info[i + 1] < 2 ? morph(i + 2) : position[i + 2]) * (1 - t) +
          destination[i + 2] * t
        let size = info[i] * (info[i + 1] === 1 ? 0.3 : 1)
        ctx.fillStyle = palettes[palette][i]
        ctx.globalAlpha = 0.58
        if (info[i + 1] >= 3)
          ctx.fillRect((x + 0.5) * w, ((0.5 - y + time * 0.01) % 1) * h, 1, 1)
        else {
          if (pulse && Math.abs(y + 0.5 - pulse) < 0.06) size *= 2
          ctx.fillRect(
            w / 2 + s * (x * c - z * d),
            h * 0.52 - s * y,
            size,
            size,
          )
        }
      }
      ctx.globalAlpha = (1 - spread) * (1 - heart)
      ctx.fillStyle = '#ffe6ac'
      ctx.textAlign = 'center'
      ctx.font = s * 0.08 + 'px serif'
      ctx.fillText('★', w / 2, h * 0.52 - s * 0.49)
    },
  }
}
