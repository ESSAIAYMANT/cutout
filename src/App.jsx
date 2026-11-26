import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw } from 'lucide-react'
import { Alert, AlertAction, AlertContent, AlertDescription, AlertIcon, AlertTitle } from '@/components/motion/alert'
import { AnimatedToastStack } from '@/components/motion/animated-toast-stack'
import { useAnimatedToastStack } from '@/components/motion/animated-toast-stack/use-animated-toast-stack'
import { Button } from '@/components/motion/button/base'
import { TooltipProvider } from '@/components/motion/tooltip'
import { DropZone } from '@/components/app/drop-zone'
import { ProcessingOverlay } from '@/components/app/processing-overlay'
import { Stage } from '@/components/app/stage'
import { ToolPanel } from '@/components/app/tool-panel'
import { removeBackground } from '@/lib/api'
import { downloadBlob, exportImage, loadImage } from '@/lib/compose'
import { ACCEPT, validateFile } from '@/lib/validate-file'

// Progress bar budget per phase: upload is measurable, processing is not.
const UPLOAD_SHARE = 0.3
const PROCESS_CEILING = 0.9

export default function App() {
  const [status, setStatus] = useState('idle') // idle | processing | done | error
  const [file, setFile] = useState(null)
  const [originalUrl, setOriginalUrl] = useState(null)
  const [cutoutUrl, setCutoutUrl] = useState(null)
  const [dims, setDims] = useState(null)
  const [phase, setPhase] = useState('upload')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState(null)
  const [quality, setQuality] = useState('auto')

  const [view, setView] = useState('compare')
  const [background, setBackground] = useState({ kind: 'transparent' })
  const [customColor, setCustomColor] = useState('#f2a03d')
  const [blur, setBlur] = useState(false)
  const [blurAmount, setBlurAmount] = useState(4)
  const [format, setFormat] = useState('png')

  const abortRef = useRef(null)
  const creepRef = useRef(null)
  const fileInputRef = useRef(null)
  const { toasts, showToast, dismissToast } = useAnimatedToastStack({ defaultDuration: 5000 })

  // Revoke object URLs when they're replaced.
  useEffect(() => () => originalUrl && URL.revokeObjectURL(originalUrl), [originalUrl])
  useEffect(() => () => cutoutUrl && URL.revokeObjectURL(cutoutUrl), [cutoutUrl])

  const stopCreep = () => {
    clearInterval(creepRef.current)
    creepRef.current = null
  }

  const process = useCallback(
    async (target) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      stopCreep()
      setStatus('processing')
      setError(null)
      setPhase('upload')
      setProgress(0.02)
      setCutoutUrl(null)

      try {
        const result = await removeBackground(target, {
          size: quality,
          signal: controller.signal,
          onProgress: ({ phase: p, value }) => {
            setPhase(p)
            if (p === 'upload') setProgress(Math.max(0.02, value * UPLOAD_SHARE))
            if (p === 'process' && !creepRef.current) {
              // Server work has no progress events; ease toward the ceiling.
              creepRef.current = setInterval(() => {
                setProgress((v) => v + (PROCESS_CEILING - v) * 0.06)
              }, 200)
            }
            if (p === 'download') {
              stopCreep()
              setProgress(PROCESS_CEILING + value * (1 - PROCESS_CEILING))
            }
          },
        })
        stopCreep()
        setProgress(1)
        const url = URL.createObjectURL(result.blob)
        setCutoutUrl(url)
        setView('compare')
        setStatus('done')
      } catch (err) {
        stopCreep()
        if (err.code === 'aborted') {
          setStatus('idle')
          return
        }
        setError({ title: titleFor(err), message: err.message })
        setStatus('error')
      }
    },
    [quality],
  )

  const acceptFile = useCallback(
    async (incoming) => {
      if (status === 'processing') return
      const check = await validateFile(incoming)
      if (!check.ok) {
        showToast({ title: check.title, description: check.message, status: 'error' })
        return
      }
      const url = URL.createObjectURL(incoming)
      try {
        const img = await loadImage(url)
        setDims({ w: img.naturalWidth, h: img.naturalHeight })
      } catch {
        URL.revokeObjectURL(url)
        showToast({
          title: "Couldn't open that image",
          description: 'The file looks damaged. Try re-saving it.',
          status: 'error',
        })
        return
      }
      setFile(incoming)
      setOriginalUrl(url)
      process(incoming)
    },
    [process, showToast, status],
  )

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file')
      const pasted = item?.getAsFile()
      if (pasted) acceptFile(pasted)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [acceptFile])

  const cancel = () => abortRef.current?.abort()

  const startOver = () => {
    cancel()
    setStatus('idle')
    setFile(null)
    setOriginalUrl(null)
    setCutoutUrl(null)
    setDims(null)
    setError(null)
  }

  const download = async (report) => {
    report(0.15)
    const blob = await exportImage({ cutoutUrl, originalUrl, background, blur, blurAmount, format })
    report(0.85)
    const base = (file?.name ?? 'image').replace(/\.[^.]+$/, '')
    downloadBlob(blob, `${base}-cutout.${format}`)
    report(1)
  }

  const hasImage = Boolean(originalUrl)
  const editing = status === 'done'

  return (
    <TooltipProvider>
      <div className="dark flex min-h-dvh flex-col bg-background text-foreground lg:h-dvh">
        <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-6">
          <a href="/" className="flex items-center gap-2.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <span aria-hidden="true" className="size-5 rounded-[3px] bg-amber [clip-path:polygon(0_0,100%_0,100%_62%,62%_100%,0_100%)]" />
            <span className="text-lg font-semibold tracking-[-0.02em] text-paper">Cutout</span>
          </a>
          {hasImage ? (
            <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={status === 'processing'}>
              <ImagePlus className="size-3.5" aria-hidden="true" />
              New photo
            </Button>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) acceptFile(f)
              e.target.value = ''
            }}
          />
        </header>

        {!hasImage ? (
          <main className="flex flex-1">
            <DropZone onFile={acceptFile} quality={quality} onQualityChange={setQuality} />
          </main>
        ) : (
          <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex min-h-[60vh] flex-1 flex-col lg:min-h-0">
              <Stage
                originalUrl={originalUrl}
                cutoutUrl={cutoutUrl}
                dims={dims}
                view={view}
                onViewChange={setView}
                background={background}
                blur={blur}
                blurAmount={blurAmount}
                busy={status === 'processing'}
                overlay={
                  status === 'processing' ? (
                    <ProcessingOverlay phase={phase} progress={progress} onCancel={startOver} />
                  ) : status === 'error' ? (
                    <div className="absolute inset-0 flex items-end bg-ink/60 p-3 backdrop-blur-[2px] sm:items-center sm:justify-center">
                      <Alert variant="destructive" className="w-full max-w-md border-line bg-panel">
                        <AlertIcon />
                        <AlertContent>
                          <AlertTitle className="text-paper">{error?.title}</AlertTitle>
                          <AlertDescription>{error?.message}</AlertDescription>
                          <AlertAction>
                            <Button size="sm" onClick={() => process(file)}>
                              <RotateCcw className="size-3.5" aria-hidden="true" />
                              Try again
                            </Button>
                            <Button size="sm" variant="ghost" onClick={startOver}>
                              Choose another photo
                            </Button>
                          </AlertAction>
                        </AlertContent>
                      </Alert>
                    </div>
                  ) : null
                }
              />
            </div>

            <aside className="w-full shrink-0 border-t border-line bg-panel/40 lg:w-[22rem] lg:overflow-y-auto lg:border-t-0 lg:border-l">
              <ToolPanel
                disabled={!editing}
                background={background}
                onBackgroundChange={(bg) => {
                  setBackground(bg)
                  setBlur(false)
                  if (view === 'compare') setView('result')
                }}
                customColor={customColor}
                onCustomColorChange={setCustomColor}
                blur={blur}
                onBlurChange={(on) => {
                  setBlur(on)
                  if (on && view === 'compare') setView('result')
                }}
                blurAmount={blurAmount}
                onBlurAmountChange={setBlurAmount}
                format={format}
                onFormatChange={setFormat}
                onDownload={download}
              />
            </aside>
          </main>
        )}

        <AnimatedToastStack toasts={toasts} onDismiss={dismissToast} fixed position="bottom-right" />
      </div>
    </TooltipProvider>
  )
}

function titleFor(err) {
  switch (err.code) {
    case 'unsupported_format':
      return "This format isn't supported"
    case 'file_too_large':
    case 'image_too_large':
      return 'Image is too large'
    case 'network':
      return "Can't reach the server"
    case 'rate_limited':
    case 'rate_limit_exceeded':
      return 'Too many requests'
    case 'timeout':
    case 'upstream_timeout':
      return 'Timed out'
    default:
      return err.status === 422 ? 'No clear subject found' : "Couldn't remove the background"
  }
}
