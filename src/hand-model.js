import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { fetchAsset } from './asset-cache.js'

// Uncompressed byte sizes used only to estimate download progress.
const SIZES = {
  'hand.task': 7819105,
  'vision_wasm_internal.wasm': 11453626,
  'vision_wasm_nosimd_internal.wasm': 10647962,
  js: 204816,
}

function estimateFor(url) {
  const name = url.split('?')[0].split('/').pop()
  return SIZES[name] ?? (name.endsWith('.js') ? SIZES.js : 0)
}

export async function loadModel(base, onProgress) {
  const paths = await FilesetResolver.forVisionTasks(new URL('wasm', base).href)
  const modelUrl = new URL('hand.task', base).href
  const targets = [
    { url: paths.wasmLoaderPath, type: 'text/javascript', estimate: estimateFor(paths.wasmLoaderPath) },
    { url: paths.wasmBinaryPath, type: 'application/wasm', estimate: estimateFor(paths.wasmBinaryPath) },
    { url: modelUrl, type: 'application/octet-stream', estimate: SIZES['hand.task'] },
  ]
  const state = targets.map((t) => ({ loaded: 0, total: t.estimate }))
  const report = () => {
    let loaded = 0
    let total = 0
    for (const s of state) {
      loaded += s.loaded
      total += s.total
    }
    onProgress?.({ stage: 'download', loaded, total })
  }

  const [loaderBlob, wasmBlob, modelBlob] = await Promise.all(
    targets.map((target, index) =>
      fetchAsset(target.url, {
        type: target.type,
        estimate: target.estimate,
        onProgress(loaded, total) {
          state[index].loaded = loaded
          state[index].total = total || target.estimate
          report()
        },
      }),
    ),
  )

  onProgress?.({ stage: 'init' })
  const loaderUrl = URL.createObjectURL(loaderBlob)
  const wasmUrl = URL.createObjectURL(wasmBlob)
  try {
    const modelAssetBuffer = new Uint8Array(await modelBlob.arrayBuffer())
    return await HandLandmarker.createFromOptions(
      { ...paths, wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl },
      {
        baseOptions: { modelAssetBuffer },
        runningMode: 'VIDEO',
        numHands: 1,
      },
    )
  } finally {
    URL.revokeObjectURL(loaderUrl)
    URL.revokeObjectURL(wasmUrl)
  }
}
