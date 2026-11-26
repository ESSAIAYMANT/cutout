import { DownloadButton } from '@/components/motion/download-button'
import { ColorPicker, ColorPickerArea, ColorPickerContent, ColorPickerHexInput, ColorPickerHue, ColorPickerTrigger } from '@/components/motion/color-picker'
import { ColorSelector, ColorSelectorItem, ColorSelectorLabel, ColorSelectorList } from '@/components/motion/color-selector'
import { RangeSlider } from '@/components/motion/range-slider'
import { Switch } from '@/components/motion/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { cn } from '@/lib/utils'

const PRESETS = [
  { value: 'transparent', label: 'Transparent', color: 'transparent' },
  { value: '#ffffff', label: 'White', color: '#ffffff' },
  { value: '#000000', label: 'Black', color: '#000000' },
  { value: '#ece6da', label: 'Paper', color: '#ece6da' },
  { value: '#cfe0f2', label: 'Sky', color: '#cfe0f2' },
  { value: '#c7d6c3', label: 'Sage', color: '#c7d6c3' },
]

const CHECKER_SWATCH =
  '[&_span.size-5]:[background-image:repeating-conic-gradient(#cfd6de_0_25%,#ffffff_0_50%)] [&_span.size-5]:[background-size:8px_8px]'

function Section({ title, hint, children, className }) {
  return (
    <section className={cn('border-b border-line px-5 py-5 last:border-b-0', className)}>
      {title ? <h2 className="text-[0.9375rem] font-semibold text-paper">{title}</h2> : null}
      {hint ? <p className="mt-1 text-sm leading-snug text-fog">{hint}</p> : null}
      <div className={cn(title && 'mt-4')}>{children}</div>
    </section>
  )
}

export function ToolPanel({
  disabled,
  background,
  onBackgroundChange,
  customColor,
  onCustomColorChange,
  blur,
  onBlurChange,
  blurAmount,
  onBlurAmountChange,
  format,
  onFormatChange,
  onDownload,
}) {
  const selected = blur
    ? ''
    : background.kind === 'transparent'
      ? 'transparent'
      : PRESETS.some((p) => p.value === background.color)
        ? background.color
        : 'custom'

  const pickCustom = (hex) => {
    onCustomColorChange(hex)
    onBackgroundChange({ kind: 'color', color: hex })
  }

  return (
    <div className={cn('flex flex-col', disabled && 'pointer-events-none opacity-45')} aria-disabled={disabled}>
      <Section title="Background">
        <ColorSelector
          value={selected}
          disabled={disabled}
          onValueChange={(v) => {
            if (v === 'custom') return pickCustom(customColor)
            onBackgroundChange(v === 'transparent' ? { kind: 'transparent' } : { kind: 'color', color: v })
          }}
        >
          <ColorSelectorLabel className="sr-only">Background color</ColorSelectorLabel>
          <ColorSelectorList className="gap-2.5">
            {PRESETS.map((p) => (
              <ColorSelectorItem
                key={p.value}
                value={p.value}
                color={p.color}
                label={p.label}
                className={p.value === 'transparent' ? CHECKER_SWATCH : undefined}
              />
            ))}
          </ColorSelectorList>
        </ColorSelector>

        <div className="mt-4 flex items-center gap-3">
          <ColorPicker
            value={customColor}
            onValueChange={pickCustom}
            alpha={false}
            disabled={disabled}
            aria-label="Custom background color"
          >
            <ColorPickerTrigger className={cn(selected === 'custom' && 'border-amber')}>
              Custom {customColor.toUpperCase()}
            </ColorPickerTrigger>
            <ColorPickerContent className="space-y-3">
              <ColorPickerArea />
              <ColorPickerHue />
              <ColorPickerHexInput />
            </ColorPickerContent>
          </ColorPicker>
        </div>
      </Section>

      <Section>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[0.9375rem] font-semibold text-paper" id="blur-title">
              Blur original background
            </h2>
            <p className="mt-1 text-sm leading-snug text-fog">Keeps the scene, softens it like a wide aperture.</p>
          </div>
          <Switch checked={blur} onCheckedChange={onBlurChange} disabled={disabled} ariaLabel="Blur original background" />
        </div>
        {blur ? (
          <div className="mt-4">
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="text-fog">Strength</span>
              <span className="text-paper tabular-nums">{blurAmount}</span>
            </div>
            <RangeSlider
              value={blurAmount}
              onValueChange={onBlurAmountChange}
              min={1}
              max={10}
              step={1}
              disabled={disabled}
              aria-label="Blur strength"
            />
          </div>
        ) : null}
      </Section>

      <Section
        title="Download"
        hint={
          blur || background.kind === 'color'
            ? 'Saved with the background you picked.'
            : 'Transparent areas stay transparent.'
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={format} onValueChange={onFormatChange} variant="segment">
            <TabsList aria-label="File format">
              <TabsTrigger value="png">PNG</TabsTrigger>
              <TabsTrigger value="webp">WebP</TabsTrigger>
            </TabsList>
          </Tabs>
          <DownloadButton
            onDownload={onDownload}
            disabled={disabled}
            className="bg-amber text-[#1d1205] hover:bg-amber/90"
            labels={{ download: `Download ${format.toUpperCase()}` }}
          />
        </div>
      </Section>
    </div>
  )
}
