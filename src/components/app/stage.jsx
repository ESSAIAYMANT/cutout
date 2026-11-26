import { useLayoutEffect, useRef, useState } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import { BeforeAfterSlider } from '@/components/motion/before-after-slider'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { Tooltip } from '@/components/motion/tooltip'
import { useZoomPan } from '@/hooks/use-zoom-pan'
import { cn } from '@/lib/utils'

/** Background + cutout, exactly as it will be exported. */
function ResultLayers({ originalUrl, cutoutUrl, background, blur, blurPx }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {blur ? (
        <img
          src={originalUrl}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full scale-[1.06] object-cover"
          style={{ filter: `blur(${blurPx}px)` }}
        />
      ) : background.kind === 'color' ? (
        <div className="absolute inset-0" style={{ backgroundColor: background.color }} />
      ) : (
        <div className="checker absolute inset-0" />
      )}
      {cutoutUrl ? (
        <img
          src={cutoutUrl}
          alt="Cutout with the background removed"
          draggable={false}
          className="absolute inset-0 h-full w-full select-none"
        />
      ) : null}
    </div>
  )
}

function IconButton({ label, onClick, disabled, children }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        className="inline-flex size-8 items-center justify-center rounded-full text-fog transition-colors hover:bg-white/5 hover:text-paper focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40"
      >
        {children}
      </button>
    </Tooltip>
  )
}

export function Stage({
  originalUrl,
  cutoutUrl,
  dims,
  view,
  onViewChange,
  background,
  blur,
  blurAmount,
  overlay,
  busy,
}) {
  const stageRef = useRef(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const { zoom, pan, zoomIn, zoomOut, reset, panHandlers, min, max } = useZoomPan(stageRef)
  const [spaceHeld, setSpaceHeld] = useState(false)

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Hold Space to pan while comparing (dragging otherwise moves the divider).
  useLayoutEffect(() => {
    const down = (e) => {
      if (e.code === 'Space' && !e.repeat && e.target === document.body) {
        e.preventDefault()
        setSpaceHeld(true)
      }
    }
    const up = (e) => e.code === 'Space' && setSpaceHeld(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // Fit the photo inside the stage with breathing room.
  const pad = box.w < 640 ? 24 : 64
  const fit = dims ? Math.min((box.w - pad) / dims.w, (box.h - pad) / dims.h) : 0
  const sheetW = dims ? Math.max(0, dims.w * fit) : 0
  const sheetH = dims ? Math.max(0, dims.h * fit) : 0
  // Blur radius in on-screen pixels, matching the export's % of the short side.
  const blurPx = (Math.min(sheetW, sheetH) * blurAmount) / 100

  const comparing = view === 'compare' && cutoutUrl && !busy
  const panning = !comparing || spaceHeld

  const layers = (
    <ResultLayers
      originalUrl={originalUrl}
      cutoutUrl={cutoutUrl}
      background={background}
      blur={blur}
      blurPx={blurPx}
    />
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={stageRef}
        onDoubleClick={panning ? reset : undefined}
        {...(panning ? panHandlers : {})}
        className={cn(
          'relative min-h-[320px] flex-1 touch-none overflow-hidden',
          panning && (zoom !== 1 || pan.x || pan.y ? 'cursor-grab active:cursor-grabbing' : 'cursor-grab'),
        )}
      >
        {dims && sheetW > 0 ? (
          <div
            className="absolute top-1/2 left-1/2"
            style={{
              width: sheetW,
              height: sheetH,
              transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            <div className="relative h-full w-full overflow-hidden rounded-md shadow-[0_30px_80px_-30px_rgb(0_0_0/0.8)] ring-1 ring-white/10">
              {comparing ? (
                <div className={cn('absolute inset-0', spaceHeld && 'pointer-events-none')}>
                  <BeforeAfterSlider
                    className="absolute inset-0 aspect-auto h-full w-full rounded-none bg-transparent"
                    labels={{ before: 'Original', after: 'Cutout', label: 'Compare original and cutout' }}
                    before={
                      <img
                        src={originalUrl}
                        alt="Original photo"
                        draggable={false}
                        className="h-full w-full select-none"
                      />
                    }
                    after={layers}
                  />
                </div>
              ) : cutoutUrl && !busy ? (
                layers
              ) : (
                <img
                  src={originalUrl}
                  alt="Original photo"
                  draggable={false}
                  className="absolute inset-0 h-full w-full select-none"
                />
              )}
              {overlay}
            </div>
          </div>
        ) : null}
      </div>

      {/* Stage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2 sm:px-4">
        <Tabs value={view} onValueChange={onViewChange} variant="segment">
          <TabsList aria-label="Preview mode">
            <TabsTrigger value="compare" disabled={!cutoutUrl || busy}>
              Compare
            </TabsTrigger>
            <TabsTrigger value="result" disabled={!cutoutUrl || busy}>
              Result
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-1">
          <IconButton label="Zoom out" onClick={zoomOut} disabled={zoom <= min}>
            <Minus className="size-4" />
          </IconButton>
          <span className="w-12 text-center text-sm text-paper tabular-nums" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <IconButton label="Zoom in" onClick={zoomIn} disabled={zoom >= max}>
            <Plus className="size-4" />
          </IconButton>
          <IconButton label="Fit to screen" onClick={reset}>
            <Maximize className="size-4" />
          </IconButton>
          <span className="ml-2 hidden text-xs text-fog lg:inline">
            {comparing ? 'Scroll to zoom, hold Space to pan' : 'Scroll to zoom, drag to pan'}
          </span>
        </div>
      </div>
    </div>
  )
}
