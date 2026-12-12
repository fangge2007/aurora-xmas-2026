// One unit is the height of the tree. Draw in random order so a shorter
// draw range retains every layer on slower devices.
export function particles(count) {
  let seed = 248
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const noise = () => random() + random() + random() - 1.5
  const tau = Math.PI * 2
  const position = [],
    destination = [],
    tint = [],
    info = []
  const ice = [
    [0.14, 0.44, 1],
    [0.3, 0.66, 1],
    [0.66, 0.88, 1],
    [0.97, 0.99, 1],
  ]
  const gold = [1, 0.56, 0.16]
  for (let i = 0; i < count; i++) {
    let x,
      y,
      z,
      color,
      size,
      type = 0
    const layer = random()
    const a = random() * tau
    if (layer < 0.71) {
      // Tiers of curved boughs. Each twig fans out from its parent branch.
      const level = Math.floor(Math.sqrt(random()) * 11)
      const h = (level + 1) / 11
      const branches = Math.round(12 + 24 * h)
      const k = Math.floor(random() * branches)
      const phase = k * 4.323 + level * 8
      const s = Math.pow(random(), 0.57)
      const twig = noise()
      const angle =
        (k * tau) / branches +
        level * 2.4 +
        0.4 * s +
        0.23 * twig +
        0.08 * Math.sin(phase)
      const radius =
        (0.021 + 0.34 * h) *
          (0.17 + 0.83 * s) *
          (0.92 + 0.085 * Math.sin(phase * 3)) +
        0.018 * noise()
      x = radius * Math.cos(angle)
      z = radius * Math.sin(angle)
      y =
        0.5 -
        h +
        (0.085 + 0.105 * h) * (1 - s) ** 2 +
        0.034 * Math.abs(twig) +
        0.019 * noise() +
        0.018 * Math.cos(phase) -
        0.024 * s
      if (y > 0.49) y = 0.49 - random() * 0.05
      color = ice[Math.floor(random() * 2 + s * 1.9)]
      size = 0.65 + random() ** 2 * 1.72
      if (random() < 0.019) {
        type = 1
        size = 7 + random() ** 2 * 15
        color = random() < 0.29 ? gold : ice[2]
      }
    } else if (layer < 0.87) {
      const t = random()
      const angle = t * tau * 4.18 + 0.15
      const width = random() < 0.48 ? 0.001 : 0.019
      const r = 0.008 + 0.376 * t + width * noise()
      x = r * Math.cos(angle)
      z = r * Math.sin(angle)
      y = 0.5 - 0.955 * t + width * noise() + 0.011 * Math.cos(2 * angle)
      color = random() < 0.96 ? gold : ice[3]
      size = 0.72 + random() * 0.95
      if (random() < 0.036) {
        type = 1
        size = 7 + random() ** 2 * 17
      }
    } else if (layer < 0.953) {
      type = 2
      const r = 0.85 * random() ** 1.7
      x = r * Math.cos(a)
      z = r * Math.sin(a)
      y = -0.556 + 0.012 * noise()
      color = random() < 0.1 ? gold : ice[1]
      size = 0.45 + random() * 1.6
    } else {
      // Screen space snow with a few out-of-focus flakes.
      type = 3
      x = random() - 0.5
      y = random() - 0.5
      z = random()
      color = random() < 0.08 ? gold : ice[2]
      size = 0.8 + random() ** 6 * 4.5
      if (random() < 0.055) {
        type = 4
        size = 7 + random() ** 2 * 18
      }
    }
    position.push(x, y, z)
    const r = 0.24 + random() * 0.99
    const v = noise() * 1.45
    destination.push(r * Math.cos(a), v, r * Math.sin(a))
    tint.push(...color)
    info.push(size, type, random() * tau)
  }
  // Sample a volumetric heart, with a denser rim for a legible silhouette.
  const valentine = []
  const curve = (a) =>
    (13 * Math.cos(a) -
      5 * Math.cos(2 * a) -
      2 * Math.cos(3 * a) -
      Math.cos(4 * a) +
      2) /
    16
  while (valentine.length < count * 3) {
    // Sample vertical slices uniformly, avoiding a bright seam down the middle.
    const x = random() * 2 - 1
    const angle = Math.asin(Math.cbrt(Math.abs(x)))
    const top = curve(angle)
    const bottom = curve(Math.PI - angle)
    const rim = random() < 0.15
    let y = random() * 2 - 1
    if (rim) y = (random() < 0.5 ? top : bottom) + noise() * 0.025
    else if (y < bottom || y > top) continue
    const depth = Math.sqrt(Math.max(0, (top - y) * (y - bottom)))
    valentine.push(0.4 * x, 0.4 * y, 0.22 * (random() * 2 - 1) * depth)
  }
  return { position, destination, tint, info, valentine }
}
