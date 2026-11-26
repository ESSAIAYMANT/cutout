// Client-side checks run before anything is uploaded. The server repeats them —
// these exist so people get an instant answer instead of a wasted upload.

export const MAX_UPLOAD_MB = 12
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
export const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function sniff(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (png.every((b, i) => bytes[i] === b)) return 'image/png'
  const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** Resolves to { ok: true, mime } or { ok: false, title, message }. */
export async function validateFile(file) {
  if (!file) return { ok: false, title: 'No file', message: 'Choose a JPG, PNG or WebP image.' }

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const mime = sniff(head)
  if (!mime) {
    const ext = file.name.includes('.') ? file.name.split('.').pop().toUpperCase() : 'This file'
    return {
      ok: false,
      title: `${ext} isn't supported`,
      message: 'Use a JPG, PNG or WebP image.',
    }
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      title: 'File is too large',
      message: `It's ${(file.size / 1048576).toFixed(1)} MB. The limit is ${MAX_UPLOAD_MB} MB.`,
    }
  }

  return { ok: true, mime }
}
