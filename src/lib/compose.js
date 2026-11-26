// Flattens the edit (background + cutout) into a downloadable file.
// Mirrors exactly what the preview layers show on screen.

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = src
  })
}

/**
 * @param {object} opts
 * @param {string} opts.cutoutUrl  transparent PNG object URL
 * @param {string} opts.originalUrl  original photo object URL (for blur)
 * @param {{ kind: 'transparent' | 'color', color?: string }} opts.background
 * @param {boolean} opts.blur
 * @param {number} opts.blurAmount  blur radius as % of the image's shorter side
 * @param {'png' | 'webp'} opts.format
 */
export async function exportImage({ cutoutUrl, originalUrl, background, blur, blurAmount, format }) {
  const cutout = await loadImage(cutoutUrl)
  const w = cutout.naturalWidth
  const h = cutout.naturalHeight

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')

  if (blur) {
    const original = await loadImage(originalUrl)
    const radius = Math.max(1, (Math.min(w, h) * blurAmount) / 100)
    ctx.save()
    ctx.filter = `blur(${radius}px)`
    // Overdraw a little so the blur doesn't pull transparent edges in.
    const pad = radius * 2
    ctx.drawImage(original, -pad, -pad, w + pad * 2, h + pad * 2)
    ctx.restore()
  } else if (background.kind === 'color') {
    ctx.fillStyle = background.color
    ctx.fillRect(0, 0, w, h)
  }

  ctx.drawImage(cutout, 0, 0, w, h)

  const mime = format === 'webp' ? 'image/webp' : 'image/png'
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export failed'))), mime, 0.95)
  })
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
