import { SAFE_COL_W } from '../canvas'
import { tableRowStepCount } from '../steps'
import type { Phrase, TableSlide } from '../types'
import type { ViewOptions } from './options'
import { CompactHeader, Marked, Reveal, SlideRoot } from './parts'
import { FS } from './typography'

/** Колонка перевода. Остаток ширины уходит испанскому — он главный. */
const RU_COL = 520

/**
 * Подпись колонки транскрипции. Это свойство нотации, а не урока, поэтому
 * живёт здесь, а не в данных: сменится нотация — сменится в одном месте.
 */
const IPA_LABEL = 'МФА'

export function TableView({
  slide,
  step,
  options,
}: {
  slide: TableSlide
  step: number
  options: ViewOptions
}) {
  const hasExpressions = slide.rows.some((row) => row.expression)
  const translationWidth = hasExpressions ? 580 : RU_COL
  const columns = options.translation ? `minmax(0, 1fr) ${translationWidth}px` : 'minmax(0, 1fr)'
  const esHeader = options.transcription
    ? `${slide.headers.es} · ${IPA_LABEL}`
    : slide.headers.es
  const rows = []
  let nextStep = 0
  for (const row of slide.rows) {
    rows.push({ row, firstStep: nextStep })
    nextStep += tableRowStepCount(row)
  }

  return (
    <SlideRoot>
      <CompactHeader title={slide.title} part={slide.part} />

      <div
        style={{
          marginTop: hasExpressions ? 14 : 22,
          width: SAFE_COL_W,
          display: 'grid',
          gridTemplateColumns: columns,
          gap: 32,
          fontSize: FS.meta,
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: 'var(--text-3)',
        }}
      >
        <span>{esHeader}</span>
        {options.translation ? <span>{slide.headers.ru}</span> : null}
      </div>

      <div
        style={{
          marginTop: 6,
          width: SAFE_COL_W,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-evenly',
        }}
      >
        {rows.map(({ row, firstStep }, index) => {
          const example = (
            <TablePhrase phrase={row} columns={columns} options={options} kind={row.expression ? 'example' : 'plain'} />
          )
          return (
            <Reveal
              key={row.es}
              shown={firstStep <= step}
              style={{
                padding: row.expression ? '0 0 14px' : '10px 0',
                borderTop: row.expression || index === 0 ? 'none' : '2px solid var(--rule)',
              }}
            >
              {row.expression ? (
                <>
                  <TablePhrase phrase={row.expression} columns={columns} options={options} kind="expression" />
                  <Reveal shown={firstStep < step} style={{ marginTop: 8 }}>
                    {example}
                  </Reveal>
                </>
              ) : example}
            </Reveal>
          )
        })}
      </div>
    </SlideRoot>
  )
}

function TablePhrase({
  phrase,
  columns,
  options,
  kind,
}: {
  phrase: Phrase
  columns: string
  options: ViewOptions
  kind: 'plain' | 'expression' | 'example'
}) {
  const compact = kind !== 'plain'
  const expression = kind === 'expression'
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: columns,
        gap: 32,
        alignItems: 'baseline',
        ...(expression ? {
          padding: '8px 0',
          border: '2px solid var(--rule)',
          borderRadius: 18,
          background: 'var(--accent-soft)',
        } : {}),
      }}
    >
      <div
        style={kind === 'example'
          ? { borderLeft: '4px solid var(--rule)', paddingLeft: 16 }
          : expression ? { paddingInline: 20 } : undefined}
      >
        <div
          style={{
            fontSize: compact ? 46 : FS.tableEs,
            fontWeight: 700,
            lineHeight: compact ? 1.04 : 1.1,
            letterSpacing: '-0.01em',
            color: expression ? 'var(--accent)' : 'var(--es)',
          }}
        >
          <Marked text={phrase.es} />
        </div>
        {options.transcription && phrase.ipa ? (
          <div
            style={{
              marginTop: 2,
              fontFamily: 'var(--font-ipa)',
              fontSize: compact ? 32 : FS.tr,
              fontWeight: 500,
              lineHeight: compact ? 1.05 : 1.15,
              color: 'var(--text-3)',
            }}
          >
            {phrase.ipa}
          </div>
        ) : null}
      </div>
      {options.translation ? (
        <div
          style={{
            fontSize: compact ? FS.ruSmall : FS.ru,
            fontWeight: 600,
            lineHeight: 1.18,
            color: 'var(--text-2)',
            paddingRight: expression ? 20 : undefined,
          }}
        >
          <Marked text={phrase.ru} />
        </div>
      ) : null}
    </div>
  )
}
