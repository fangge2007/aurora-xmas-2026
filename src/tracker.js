// Only one bitmap may be in flight. The next sample always comes from
// the latest video frame, regardless of how long inference takes.
export async function tracker(session, base) {
  if (
    typeof Worker === 'function' &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas === 'function'
  ) {
    try {
      const worker = new Worker(new URL('./hand-worker.js', import.meta.url))
      let resolve, reject
      function dispose() {
        worker.terminate()
        reject?.(new Error('Tracking stopped'))
      }
      session.dispose = dispose
      worker.onmessage = ({ data }) =>
        data.error ? reject(new Error(data.error)) : resolve(data)
      worker.onerror = (e) => {
        e.preventDefault()
        reject(new Error(e.message))
      }
      function send(data, transfer = []) {
        return new Promise((ok, fail) => {
          resolve = ok
          reject = fail
          worker.postMessage(data, transfer)
        })
      }
      await send({ base })
      return {
        worker: true,
        interval: 1000 / 30,
        async detect(video, time) {
          const bitmap = await createImageBitmap(video)
          if (session.stopped) {
            bitmap.close()
            return
          }
          return send({ bitmap, time }, [bitmap])
        },
      }
    } catch (error) {
      session.dispose?.()
      if (session.stopped) throw error
      console.warn('Using main thread for hand tracking', error)
    }
  }
  return localTracker(session, base)
}

export async function localTracker(session, base) {
  const { loadModel } = await import('./hand-model')
  const model = await loadModel(base)
  session.dispose = () => model.close()
  if (session.stopped) session.dispose()
  return {
    interval: 1000 / 16,
    detect: (video, time) => model.detectForVideo(video, time),
  }
}
