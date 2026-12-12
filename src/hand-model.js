import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'

export async function loadModel(base) {
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', base).href)
  return HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL('hand.task', base).href },
    runningMode: 'VIDEO',
    numHands: 1,
  })
}
