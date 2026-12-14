import { tracker, localTracker } from './tracker.js'
export function classify(hand, selecting = false, holding = false) {
  if (!hand) return ''
  const distance = (a, b) =>
    Math.hypot(...['x', 'y', 'z'].map((key) => hand[a][key] - hand[b][key]))
  const width = distance(5, 17)
  if (!width) return ''
  // Compare fingertips with the middle knuckles in 3D. Use the palm
  // width as a scale so this works at different camera distances.
  let curled = 0,
    extended = 0,
    mask = 0
  for (const tip of [8, 12, 16, 20]) {
    const reach = (distance(tip, 0) - distance(tip - 2, 0)) / width
    if (reach < 0.12 || distance(tip, tip - 3) < 0.42 * width) curled++
    else if (reach > 0.19) {
      extended++
      mask |= 1 << ((tip - 8) / 4)
    }
  }
  // Thumb and index may meet with the remaining fingers folded. Use a
  // wider release threshold to avoid flickering when the tips occlude.
  const gap = distance(4, 8) / width
  const reach = (distance(8, 0) - distance(5, 0)) / width
  const near = gap < (holding ? 0.62 : selecting ? 0.52 : 0.44)
  const bentPinch =
    (selecting || holding) &&
    distance(8, 5) > 0.48 * width &&
    distance(8, 0) > distance(6, 0) - 0.06 * width
  if (
    near &&
    (extended >= 2 || bentPinch || reach > (selecting || holding ? 0.04 : 0.16))
  )
    return 'pinch'
  // In a fist the thumb often rests directly on the index fingertip.
  // A fully straight pointing index must be distinct from a loose fist.
  if (
    mask === 1 &&
    curled >= 2 &&
    distance(8, 5) > width * 0.6 &&
    distance(8, 0) - distance(6, 0) > width * 0.21
  )
    return 'point'
  if (curled >= 3) return 'fist'

  if (mask === 3 && curled === 2 && distance(8, 12) > width * 0.34)
    return 'heart'
  if (mask === 7 && curled === 1) return 'palette'
  return extended === 4 ? 'open' : ''
}

export function setupHands(button, notice, action, selecting) {
  let current
  function label(text, title, enabled) {
    button.querySelector('span').textContent = text
    button.title = title
    button.ariaLabel = title
    button.ariaPressed = String(enabled)
  }
  function stop() {
    const session = current
    current = null
    label('开启手势', '摄像头已关闭，点击开启本地手势识别', false)
    if (!session) return
    action('reset')
    clearTimeout(session.timer)
    clearTimeout(session.startup)
    session.stream?.getTracks().forEach((track) => track.stop())
    session.video.srcObject = null
    session.video.remove()
    session.stopped = true
    session.dispose?.()
  }
  stop()
  button.onclick = async () => {
    if (current) return stop()
    if (!navigator.mediaDevices?.getUserMedia)
      return notice('摄像头不可用，请使用 HTTPS 和支持摄像头的浏览器')
    const video = document.createElement('video')
    video.playsInline = video.muted = video.defaultMuted = true
    video.autoplay = true
    video.className = 'tracking-video'
    video.setAttribute('aria-hidden', 'true')
    const session = (current = { video })
    label('取消请求', '正在请求摄像头权限，点击取消', false)
    let timeoutMessage = '等待摄像头授权超时，可重试或在系统浏览器打开'
    session.startup = setTimeout(() => {
      if (current !== session) return
      stop()
      notice(timeoutMessage)
    }, 40000)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 480, height: 360 },
        audio: false,
      })
      if (current !== session)
        return stream.getTracks().forEach((t) => t.stop())
      session.stream = stream
      stream.getVideoTracks()[0].onended = () => {
        if (current === session) {
          stop()
          notice('摄像头已断开')
        }
      }
      timeoutMessage = '摄像头画面未启动，可重试或在系统浏览器打开'
      label('启动摄像头 · 取消', '正在启动摄像头画面，点击取消', true)
      document.body.append(video)
      video.srcObject = stream
      await video.play()
      if (current !== session) return
      clearTimeout(session.startup)
      label('加载手势模型 · 取消', '正在加载手势模型，点击取消', true)
      session.onProgress = (p) => {
        if (current !== session) return
        if (p.stage === 'init') {
          label('初始化手势模型 · 取消', '正在初始化手势模型，点击取消', true)
        } else {
          const pct =
            p.total > 0
              ? ` ${Math.min(99, Math.floor((p.loaded / p.total) * 100))}%`
              : ''
          label(`加载手势模型${pct} · 取消`, '正在下载手势模型，点击取消', true)
        }
      }
      const base = new URL(import.meta.env.BASE_URL, document.baseURI).href
      let engine = await tracker(session, base)
      if (current !== session) return
      label('关闭手势', '摄像头已开启，点击关闭手势', true)
      notice('张掌散开 · 握拳聚合 · 更多手势见「玩法」')
      const recent = []
      const names = {
        open: '张掌',
        fist: '握拳',
        pinch: '捏指',
        point: '旋转',
        heart: '爱心',
        palette: '换色',
      }
      let previousX,
        previousTime = 0
      let last = '',
        time = -1
      async function detect() {
        const start = performance.now()
        if (current !== session) return
        try {
          if (
            !document.hidden &&
            video.readyState >= 2 &&
            video.currentTime !== time
          ) {
            time = video.currentTime
            let result
            try {
              result = await engine.detect(video, start)
            } catch (error) {
              if (current !== session || !engine.worker) throw error
              session.dispose()
              engine = await localTracker(session, base)
              if (current !== session) return
              result = engine.detect(video, performance.now())
            }
            if (current !== session) return
            const aimed = selecting()
            const gesture = classify(
              result.worldLandmarks?.[0] ?? result.landmarks[0],
              aimed,
              last === 'pinch',
            )
            // Two matching observations in three tolerate one occluded frame.
            recent.push(gesture)
            const deliberate = ['heart', 'palette'].includes(gesture)
            // Fast confirmation for a deliberately selected card. Give
            // transition poses time to settle before cancelling the aim.
            const needed =
              aimed && gesture === 'pinch'
                ? 1
                : aimed && (gesture === 'fist' || gesture === 'open')
                  ? 5
                  : deliberate
                    ? 6
                    : gesture === 'point'
                      ? 3
                      : gesture
                        ? 2
                        : 5
            while (recent.length > needed + (gesture ? 1 : 0)) recent.shift()
            const votes = recent.filter((entry) => entry === gesture).length
            if (gesture !== last && votes >= needed) {
              last = gesture
              recent.length = 0
              label(
                gesture ? names[gesture] + ' · 关闭' : '关闭手势',
                '摄像头已开启，点击关闭手势',
                true,
              )
              if (gesture && gesture !== 'point') action(gesture)
            }
            // Mirror the camera, and forget the anchor when tracking is lost.
            const x = result.landmarks?.[0]?.[8]?.x
            if (last === 'point' && gesture === 'point' && Number.isFinite(x)) {
              action('aim', { x, y: result.landmarks[0][8].y })
              const delta = previousX - x
              if (
                previousX === undefined ||
                start - previousTime > 180 ||
                Math.abs(delta) > 0.24
              ) {
                previousX = x
              } else {
                // Leave a small noise margin, without quantising slow swipes.
                const move =
                  Math.sign(delta) * Math.max(0, Math.abs(delta) - 0.0025)
                if (move) action('point', move * 6)
                previousX -= move
              }
              previousTime = start
            } else if (last !== 'point') previousX = undefined
          }
          const delay = !document.hidden
            ? Math.max(5, engine.interval - (performance.now() - start))
            : 200
          session.timer = setTimeout(detect, delay)
        } catch {
          if (current !== session) return
          stop()
          notice('手势识别已停止，仍可点击或拖动')
        }
      }
      detect()
    } catch (error) {
      if (current !== session) return
      stop()
      const message = String(error)
      notice(
        error.name === 'NotAllowedError'
          ? '摄像头权限未授予，仍可点击或拖动'
          : message.includes('HAND_ASSET_DOWNLOAD_FAILED') ||
              message.includes('Hand tracker did not respond')
            ? '手势模型下载中断，已完成的部分会保留，可再次点击重试'
            : '无法启动手势识别，仍可点击或拖动',
      )
    }
  }
  return stop
}
