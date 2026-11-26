import { useRef, useState } from 'react'
import { ImageUp } from 'lucide-react'
import { Button } from '@/components/motion/button/base'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { ACCEPT, MAX_UPLOAD_MB } from '@/lib/validate-file'
import { cn } from '@/lib/utils'

export function DropZone({ onFile, quality, onQualityChange }) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)
  const depth = useRef(0)

  const pick = (files) => {
    const file = files?.[0]
    if (file) onFile(file)
  }

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current += 1
        setOver(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current -= 1
        if (depth.current <= 0) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        depth.current = 0
        setOver(false)
        pick(e.dataTransfer.files)
      }}
      className="relative flex h-full w-full items-center justify-center p-4 sm:p-8"
    >
      <div
        className={cn(
          'relative flex w-full max-w-3xl flex-col items-start gap-8 rounded-[28px] border-2 border-dashed px-6 py-10 transition-colors duration-200 sm:px-12 sm:py-16',
          over ? 'border-amber bg-amber/[0.06]' : 'border-line',
        )}
      >
        {/* Cut-corner mark: a piece of amberlith peeled back. */}
        <span
          aria-hidden="true"
          className={cn(
            'absolute -top-px -right-px size-14 rounded-tr-[28px] bg-amber transition-transform duration-300 [clip-path:polygon(0_0,100%_0,100%_100%)]',
            over && 'scale-110',
          )}
        />

        <h1 className="max-w-[14ch] text-[2.5rem] leading-[0.95] font-semibold tracking-[-0.035em] text-paper sm:text-[4rem]">
          {over ? 'Let go to start.' : 'Drop a photo. Keep the subject.'}
        </h1>

        <p className="max-w-[46ch] text-base leading-relaxed text-fog">
          The background comes off and you get a transparent PNG. JPG, PNG or WebP up to{' '}
          {MAX_UPLOAD_MB} MB. You can also paste an image with Ctrl+V.
        </p>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <Button size="lg" onClick={() => inputRef.current?.click()}>
            <ImageUp className="size-5" aria-hidden="true" />
            Choose a photo
          </Button>

          <div className="flex items-center gap-3">
            <span className="text-sm text-fog" id="quality-label">
              Quality
            </span>
            <Tabs value={quality} onValueChange={onQualityChange} variant="segment">
              <TabsList aria-labelledby="quality-label">
                <TabsTrigger value="auto">Best available</TabsTrigger>
                <TabsTrigger value="preview">Fast preview</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            pick(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
