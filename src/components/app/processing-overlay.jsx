import { X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { ThinkingShimmer } from '@/components/agents/loading-states/thinking-shimmer'
import { Button } from '@/components/motion/button/base'

const PHASE_LABEL = {
  upload: 'Uploading photo',
  process: 'Isolating the subject',
  download: 'Finishing the cutout',
}

/** Sits over the original photo while the cutout is being made. */
export function ProcessingOverlay({ phase, progress, onCancel }) {
  const reduce = useReducedMotion()
  const pct = Math.round(progress * 100)

  return (
    <div className="absolute inset-0 overflow-hidden" aria-live="polite">
      <div className="absolute inset-0 bg-ink/45 backdrop-blur-[3px]" />
      {/* Amberlith scan beam */}
      <div className="scan-beam absolute inset-x-0 top-0 h-[10%]">
        <div className="h-full w-full bg-gradient-to-b from-transparent via-amber/35 to-transparent" />
        <div className="absolute inset-x-0 top-1/2 h-px bg-amber shadow-[0_0_18px_2px_rgb(242_160_61/0.7)]" />
      </div>

      <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-line bg-panel/90 p-4 backdrop-blur-md sm:inset-x-auto sm:right-4 sm:bottom-4 sm:left-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <ThinkingShimmer className="text-sm text-paper">{PHASE_LABEL[phase]}…</ThinkingShimmer>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-fog tabular-nums">{pct}%</span>
            <Button variant="ghost" size="sm" onClick={onCancel}>
              <X className="size-3.5" aria-hidden="true" />
              Cancel
            </Button>
          </div>
        </div>
        <div
          className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-label={PHASE_LABEL[phase]}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <motion.div
            className="h-full origin-left rounded-full bg-amber"
            initial={false}
            animate={{ scaleX: progress }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 24 }}
          />
        </div>
      </div>
    </div>
  )
}
