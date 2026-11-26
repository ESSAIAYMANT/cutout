// Talks to our own backend only. The remove.bg key never reaches the browser.

const API_BASE = import.meta.env.VITE_API_BASE ?? ''

export class ApiError extends Error {
  constructor(message, { code = 'unknown', status = 0 } = {}) {
    super(message)
    this.code = code
    this.status = status
  }
}

/**
 * Upload an image and get a transparent PNG back.
 * XHR instead of fetch so upload and download progress can be reported.
 *
 * onProgress receives { phase: 'upload' | 'process' | 'download', value: 0..1 }.
 */
export function removeBackground(file, { size = 'auto', onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('image_file', file)
    form.append('size', size)

    xhr.open('POST', `${API_BASE}/api/remove-bg`)
    xhr.responseType = 'blob'
    xhr.timeout = 120_000

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.({ phase: 'upload', value: e.loaded / e.total })
    }
    xhr.upload.onload = () => onProgress?.({ phase: 'process', value: 0 })
    xhr.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.({ phase: 'download', value: e.loaded / e.total })
    }

    xhr.onload = async () => {
      if (xhr.status === 200) {
        resolve({
          blob: xhr.response,
          credits: xhr.getResponseHeader('X-Credits-Charged'),
          detectedType: xhr.getResponseHeader('X-Type'),
        })
        return
      }
      let code = 'unknown'
      let message = 'Something went wrong processing your photo. Try again.'
      try {
        const body = JSON.parse(await xhr.response.text())
        code = body?.error?.code ?? code
        message = body?.error?.message ?? message
      } catch {
        // non-JSON error body (e.g. proxy failure) — keep the default message
      }
      if (xhr.status === 502 && code === 'unknown') {
        message = "The background service can't be reached. Make sure the backend is running on port 8000."
      }
      reject(new ApiError(message, { code, status: xhr.status }))
    }

    xhr.onerror = () =>
      reject(
        new ApiError("Can't reach the server. Check that the backend is running and try again.", {
          code: 'network',
        }),
      )
    xhr.ontimeout = () =>
      reject(new ApiError('This is taking too long. Try a smaller image.', { code: 'timeout' }))
    xhr.onabort = () => reject(new ApiError('Cancelled', { code: 'aborted' }))

    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
