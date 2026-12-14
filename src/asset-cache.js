export const CACHE = 'aurora-hand-0.10.32-f16v1'

let cleaned = false

async function openCache() {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(CACHE)
    if (!cleaned) {
      cleaned = true
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('aurora-hand-') && k !== CACHE)
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => {})
    }
    return cache
  } catch {
    return null
  }
}

async function readStream(url, { onProgress, estimate, stallMs, type }) {
  const controller = new AbortController()
  let timer
  const reset = () => {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(new Error('Stall timeout')), stallMs)
  }
  reset()
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const encoding = response.headers.get('content-encoding')
    const rawLength = Number(response.headers.get('content-length'))
    const exactLength = !encoding && Number.isFinite(rawLength) && rawLength > 0 ? rawLength : 0
    const total = exactLength || estimate || 0

    if (!response.body) {
      const blob = await response.blob()
      const typed = blob.type === type ? blob : new Blob([blob], { type })
      onProgress?.(typed.size, total || typed.size)
      return typed
    }

    const reader = response.body.getReader()
    const chunks = []
    let loaded = 0
    onProgress?.(0, total)
    while (true) {
      reset()
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      loaded += value.byteLength
      onProgress?.(loaded, Math.max(total, loaded))
    }
    if (exactLength && loaded !== exactLength) {
      throw new Error(`Incomplete body: ${loaded}/${exactLength}`)
    }
    return new Blob(chunks, { type })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Fetch a model/WASM asset with Cache API persistence, stall detection, and retries.
 */
export async function fetchAsset(
  url,
  { onProgress, estimate = 0, stallMs = 20000, retries = 3, type = 'application/octet-stream' } = {},
) {
  const cache = await openCache()
  if (cache) {
    try {
      const hit = await cache.match(url)
      if (hit) {
        const blob = await hit.blob()
        const typed = blob.type === type ? blob : new Blob([blob], { type })
        onProgress?.(typed.size, typed.size)
        return typed
      }
    } catch {
      // Ignore cache read failures and fall back to network.
    }
  }

  let lastError
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)))
    }
    try {
      const blob = await readStream(url, { onProgress, estimate, stallMs, type })
      if (cache) {
        try {
          await cache.put(url, new Response(blob, { headers: { 'content-type': type } }))
        } catch {
          // Ignore quota or WebView cache write failures.
        }
      }
      return blob
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`HAND_ASSET_DOWNLOAD_FAILED: ${url}`, { cause: lastError })
}
