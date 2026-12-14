// Dynamic import keeps this a classic worker for MediaPipe importScripts in dev.

let model
self.onmessage = async ({ data: { base, bitmap, time } }) => {
  try {
    if (base) {
      const { loadModel } = await import('./hand-model.js')
      model = await loadModel(base, (progress) => self.postMessage({ progress }))
      self.postMessage({ ready: true })
    } else {
      const { landmarks, worldLandmarks } = model.detectForVideo(bitmap, time)
      self.postMessage({ landmarks, worldLandmarks })
    }
  } catch (error) {
    self.postMessage({ error: String(error) })
  } finally {
    bitmap?.close()
  }
}
