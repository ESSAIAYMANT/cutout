import { useCallback, useEffect, useRef, useState } from 'react'

const MIN = 0.25
const MAX = 6

const clampZoom = (z) => Math.min(MAX, Math.max(MIN, z))

/**
 * Zoom + pan state for the stage. Zoom anchors on the cursor for wheel input
 * and on the centre for button input. Pan is in screen pixels.
 */
export function useZoomPan(stageRef) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef(null)

  const zoomTo = useCallback(
    (next, anchor) => {
      setZoom((prev) => {
        const z = clampZoom(next(prev))
        if (anchor) {
          // Keep the point under the cursor fixed while scaling.
          setPan((p) => ({
            x: anchor.x - (anchor.x - p.x) * (z / prev),
            y: anchor.y - (anchor.y - p.y) * (z / prev),
          }))
        } else {
          setPan((p) => ({ x: p.x * (z / prev), y: p.y * (z / prev) }))
        }
        return z
      })
    },
    [],
  )

  const zoomIn = useCallback(() => zoomTo((z) => z * 1.25), [zoomTo])
  const zoomOut = useCallback(() => zoomTo((z) => z / 1.25), [zoomTo])
  const reset = useCallback(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [])

  // Non-passive wheel listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const anchor = {
        x: e.clientX - rect.left - rect.width / 2,
        y: e.clientY - rect.top - rect.height / 2,
      }
      const factor = Math.exp(-e.deltaY * 0.0015)
      zoomTo((z) => z * factor, anchor)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [stageRef, zoomTo])

  const panHandlers = {
    onPointerDown(e) {
      if (e.button !== 0 && e.button !== 1) return
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e) {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      d.x = e.clientX
      d.y = e.clientY
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }))
    },
    onPointerUp(e) {
      if (drag.current?.id === e.pointerId) drag.current = null
    },
    onPointerCancel() {
      drag.current = null
    },
  }

  return { zoom, pan, zoomIn, zoomOut, reset, panHandlers, min: MIN, max: MAX }
}
