/**
 * PDF-конспект урока для печати на A4: `npm run lessons:pdf -- N [--html]`,
 * практического урока — `npm run lessons:pdf -- pN`.
 *
 * Порядок: шапка → теория (table, rule, conjugation, conjugationCompare,
 * compare, text по разделам) →
 * сводные таблицы (handoutTables) →
 * практика «переведи сам» с пустой колонкой → диалоги → новые слова →
 * итог урока → ответы с новой страницы. `notes` в конспект не попадают.
 *
 * У практики теории и новых слов нет: практика → диалоги → итог → ответы.
 * Её `text` повторяет задания группы «Рассказ», поэтому он идёт после
 * ответов, а не перед заданиями.
 *
 * Результат — handouts/free/lesson-NN.pdf или handouts/paid/lesson-NN.pdf,
 * у практики — practice-NN.pdf (граница — freeFullUntil в
 * handouts.config.ts, практика — как урок, после которого она стоит);
 * с `--html` рядом кладётся .html для отладки вёрстки. `--theme=имя` —
 * другая палитра (по умолчанию HANDOUTS.theme).
 */
import { relative } from 'node:path'
import { chromium } from 'playwright'
import type {
  ConjugationCompareSlideSource,
  ConjugationSlideSource,
  DialogueSlideSource,
  LessonSource,
  PracticePhraseSource,
  RuleSlideSource,
  SlideSource,
  TableSlideSource,
  TextSlideSource,
} from '../src/features/lessons/source.ts'
import { plainText } from '../src/features/slides/markup.ts'
import {
  escape,
  handoutPalette,
  handoutPath,
  handoutSeries,
  htmlPage,
  ipa,
  marked,
  printPdf,
  renderCompare,
  renderHeader,
  tbody,
} from './handout-common.ts'
import { LEVEL_RANGES, loadPractices, ROOT } from './lessons.ts'
import { matchesLessonNumber, numberWithPart } from '../src/features/lessons/numbering.ts'

const args = process.argv.slice(2)
const withHtml = args.includes('--html')
const arg = args.find((a) => !a.startsWith('--'))
const isPractice = /^p\d+$/i.test(arg ?? '')
const { target, load } = handoutSeries(isPractice ? arg!.slice(1) : arg)
if (!target) {
  console.error(
    'Использование: npm run lessons:pdf -- <номер урока> | pN | tN [--html] [--theme=палитра]',
  )
  process.exit(1)
}
const palette = handoutPalette(args)

const { lessons, errors } = load()
const practices = isPractice ? loadPractices() : undefined
const found = (practices ?? { lessons }).lessons.find(({ lesson }) => matchesLessonNumber(lesson, target))
if (!found) {
  for (const error of practices?.errors ?? errors) console.error(`✗ ${error}`)
  const missing = isPractice ? `Практика ${arg} не найдена или не прошла` : `Урок ${arg} не найден или не прошёл`
  console.error(`\n${missing} проверку (npm run lessons:validate).`)
  process.exit(1)
}

// --- html --------------------------------------------------------------------

const CYRILLIC = /[а-яё]/i

interface RunSlide {
  dialogue: DialogueSlideSource
  text: TextSlideSource
}

/**
 * Подряд идущие диалоги (тексты) с одинаковым title — один диалог,
 * как «1/2», «2/2» на слайдах.
 */
function runsOf<T extends keyof RunSlide>(
  slides: SlideSource[],
  type: T,
): { title: string; slides: RunSlide[T][] }[] {
  const runs: { title: string; slides: RunSlide[T][] }[] = []
  slides.forEach((slide, i) => {
    if (slide.type !== type) return
    const current = slide as RunSlide[T]
    const previous = slides[i - 1]
    const last = runs.at(-1)
    if (last && previous?.type === type && previous.title === current.title) last.slides.push(current)
    else runs.push({ title: current.title, slides: [current] })
  })
  return runs
}

function renderTable(lesson: LessonSource, title: string, slides: TableSlideSource[]): string {
  const headers = { ...lesson.tableHeaders, ...slides[0]!.headers }
  const rows = slides
    .flatMap((slide) => slide.rows)
    .flatMap((row) => {
      const example = `<tr><td class="es">${marked(row.es)}</td><td>${ipa(row.ipa)}</td><td>${marked(row.ru)}</td></tr>`
      if (!row.expression) return [example]
      const { es, ru, ipa: transcription } = row.expression
      return [
        `<tr><td class="es"><strong>${marked(es)}</strong></td><td>${ipa(transcription)}</td><td>${marked(ru)}</td></tr>`,
        example,
      ]
    })
  return `<div><h3>${escape(title)}</h3>
<table class="words"><colgroup><col class="c-es"><col class="c-ipa"><col></colgroup>
<thead><tr><th>${escape(headers.es)}</th><th>Произношение</th><th>${escape(headers.ru)}</th></tr></thead>
${tbody(rows)}</table></div>`
}

/** Текст абзацем, перевод — абзацем под ним, как на слайде. Части «1/2» — один текст. */
function renderText(title: string, slides: TextSlideSource[]): string {
  const sentences = slides.flatMap((slide) => slide.sentences)
  const paragraph = (key: 'es' | 'ru') => sentences.map((s) => marked(s[key])).join(' ')
  return `<div class="block"><h3>${escape(title)}</h3>
<p class="story-text es">${paragraph('es')}</p>
<p class="story-text ru">${paragraph('ru')}</p></div>`
}

function renderRule(slide: RuleSlideSource): string {
  const pattern = slide.pattern
    .map((item) => {
      if (item === '+') return '<span class="plus">+</span>'
      return `<span class="${CYRILLIC.test(item) ? 'slot' : 'chip'}">${escape(item)}</span>`
    })
    .join('')
  const examples = slide.examples
    .map(
      (example) =>
        `<li><span class="es">${marked(example.es)}</span> ${ipa(example.ipa)}<br><span class="ru">${marked(example.ru)}</span></li>`,
    )
    .join('')
  return `<div class="block rule"><h3>${escape(slide.title)}</h3>
<div class="pattern">${pattern}</div>
${slide.text ? `<p class="text">${escape(slide.text)}</p>` : ''}
<ul class="examples">${examples}</ul></div>`
}

function renderConjugation(slide: ConjugationSlideSource): string {
  const rows = slide.rows
    .map(
      (row) =>
        `<tr><td class="pronoun">${escape(row.pronoun)}</td><td class="es">${escape(row.stem)}<strong>${escape(row.ending)}</strong></td><td>${ipa(row.ipa)}</td><td>${escape(row.ru)}</td></tr>`,
    )
    .join('')
  return `<div class="block"><h3><span class="es">${escape(slide.verb)}</span> — ${escape(slide.ru)}</h3>
<table class="words"><tbody>${rows}</tbody></table></div>`
}

/** Два глагола рядом: у каждого — форма и транскрипция, перевод — в шапке. */
function renderConjugationCompare(slide: ConjugationCompareSlideSource): string {
  const head = slide.verbs
    .map((verb) => `<th colspan="2"><span class="es">${escape(verb.verb)}</span> — ${escape(verb.ru)}</th>`)
    .join('')
  const rows = slide.rows
    .map((row) => {
      const forms = row.forms
        .map(
          (form) =>
            `<td class="es">${escape(form.stem)}<strong>${escape(form.ending)}</strong></td><td>${ipa(form.ipa)}</td>`,
        )
        .join('')
      return `<tr><td class="pronoun">${escape(row.pronoun)}</td>${forms}</tr>`
    })
    .join('')
  return `<div class="block"><h3>${escape(slide.title)}</h3>
<table class="words"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
}

function renderTheory(lesson: LessonSource): string {
  const parts: string[] = []
  let section = ''
  let sectionHint = ''
  let pending: string[] = []

  const flush = () => {
    if (pending.length === 0) return
    parts.push(
      `<section><h2>${escape(section)}</h2>${sectionHint ? `<p class="hint">${escape(sectionHint)}</p>` : ''}${pending.join('')}</section>`,
    )
    pending = []
  }

  const slides = lesson.slides
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i]!
    switch (slide.type) {
      case 'section':
        flush()
        section = slide.title
        sectionHint = slide.hint ?? ''
        break
      case 'table': {
        const run = [slide]
        while (true) {
          const next = slides[i + 1]
          if (next?.type !== 'table' || next.title !== slide.title) break
          run.push(next)
          i++
        }
        pending.push(renderTable(lesson, slide.title, run))
        break
      }
      case 'text': {
        const run = [slide]
        while (true) {
          const next = slides[i + 1]
          if (next?.type !== 'text' || next.title !== slide.title) break
          run.push(next)
          i++
        }
        pending.push(renderText(slide.title, run))
        break
      }
      case 'rule':
        pending.push(renderRule(slide))
        break
      case 'conjugation':
        pending.push(renderConjugation(slide))
        break
      case 'conjugationCompare':
        pending.push(renderConjugationCompare(slide))
        break
      case 'compare':
        pending.push(renderCompare(slide.title, slide.left, slide.right))
        break
      default:
        break
    }
  }
  flush()
  return parts.join('')
}

/** Сводные таблицы: подписи строк слева, в ячейке «es — ru». */
function renderHandoutTables(lesson: LessonSource): string {
  return (lesson.handoutTables ?? [])
    .map((table) => {
      const head = table.columns.map((column) => `<th>${escape(column)}</th>`).join('')
      const rows = table.rows.map((row) => {
        const cells = row.cells
          .map(
            (cell) =>
              `<td><span class="es">${marked(cell.es)}</span>${cell.ru ? ` — <span class="ru">${marked(cell.ru)}</span>` : ''}</td>`,
          )
          .join('')
        return `<tr><td class="label">${escape(row.label)}</td>${cells}</tr>`
      })
      return `<section class="block"><h2>${escape(table.title)}</h2>
<table class="grid"><thead><tr><th></th>${head}</tr></thead>
${tbody(rows)}</table></section>`
    })
    .join('')
}

interface Task {
  n: number
  phrase: PracticePhraseSource
}

function practiceByGroup(lesson: LessonSource): { name: string; tasks: Task[] }[] {
  let n = 0
  const practice = lesson.slides
    .filter((slide) => slide.type === 'practice')
    .map(({ group, phrase }) => ({ group, phrase, n: ++n }))
  const groups: { name: string; tasks: Task[] }[] = lesson.practiceGroups.map(({ name }) => ({
    name,
    tasks: practice.filter((s) => s.group === name),
  }))
  for (const { name, tasks } of lesson.handoutPractice ?? []) {
    groups.push({ name, tasks: tasks.map((phrase) => ({ n: ++n, phrase })) })
  }
  return groups.filter((group) => group.tasks.length > 0)
}

const task = (t: Task): string =>
  `<td class="num">${t.n}</td><td>${marked(t.phrase.ru)}${t.phrase.hint ? ` <span class="task-hint">(${escape(t.phrase.hint)})</span>` : ''}</td>`

function renderPractice(lesson: LessonSource, answers: boolean): string {
  const groups = practiceByGroup(lesson)
  if (groups.length === 0) return ''
  const body = groups
    .map((group) => {
      const rows = group.tasks
        .map((t) => {
          if (!answers) return `<tr class="task">${task(t)}<td class="blank"></td></tr>`
          const alternatives = (t.phrase.alternatives ?? []).map(marked).join('; ')
          return `<tr>${task(t)}<td class="es">${marked(t.phrase.es)}${alternatives ? `<br><span class="alt">или ${alternatives}</span>` : ''}</td></tr>`
        })
      return `<h3>${escape(group.name)}</h3>
<table class="practice"><colgroup><col class="c-num"><col class="c-ru"><col></colgroup>
<thead><tr><th>№</th><th>По-русски</th><th>По-испански</th></tr></thead>${tbody(rows)}</table>`
    })
    .join('')
  return answers
    ? `<section class="answers"><h2>Ответы к практике</h2>${body}</section>`
    : `<section><h2>Практика</h2><p class="hint">Переведите на испанский письменно, потом сверьтесь с ответами в конце.</p>${body}</section>`
}

function renderDialogues(lesson: LessonSource): string {
  const runs = runsOf(lesson.slides, 'dialogue')
  if (runs.length === 0) return ''
  const body = runs
    .map((run) => {
      const lines = run.slides
        .flatMap((slide) => slide.lines)
        .map(
          (line) =>
            `<tr><td class="speaker">${escape(lesson.speakers[line.speaker] ?? line.speaker)}:</td><td><span class="es">${marked(line.es)}</span><br><span class="ru">${marked(line.ru)}</span></td></tr>`,
        )
      return `<div><h3>${escape(run.title)}</h3><table class="dialogue">${tbody(lines)}</table></div>`
    })
    .join('')
  return `<section><h2>Диалоги</h2>${body}</section>`
}

/**
 * «¿Cómo te llamas?» и «¿cómo te llamas?» — одно и то же. Тире убираем:
 * в «vender — Vendo un coche.» слов столько же, сколько в «benˈdeɾ · ˈbendo un ˈkotʃe».
 */
const wordKey = (text: string): string =>
  plainText(text)
    .toLowerCase()
    .replace(/[¿?¡!.,…—]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Все фразы урока с транскрипцией; таблицы первыми — это новые слова. */
function phrasesWithIpa(lesson: LessonSource): { es: string; ipa: string }[] {
  const tables: { es: string; ipa?: string }[] = []
  const rest: { es: string; ipa?: string }[] = []
  for (const slide of lesson.slides) {
    if (slide.type === 'table') {
      tables.push(...slide.rows.flatMap((row) => row.expression ? [row.expression, row] : [row]))
    }
    if (slide.type === 'rule') rest.push(...slide.examples)
    if (slide.type === 'practice') rest.push(slide.phrase)
    if (slide.type === 'compare') rest.push(...slide.left.items, ...slide.right.items)
    if (slide.type === 'conjugation') {
      rest.push(...slide.rows.map((row) => ({ es: row.stem + row.ending, ipa: row.ipa })))
    }
    if (slide.type === 'conjugationCompare') {
      rest.push(...slide.rows.flatMap((row) => row.forms.map((f) => ({ es: f.stem + f.ending, ipa: f.ipa }))))
    }
  }
  return [...tables, ...rest].filter((p): p is { es: string; ipa: string } => Boolean(p.ipa))
}

/**
 * Транскрипция слова словаря из фраз с `ipa`: сначала фраза целиком
 * («¿Cómo te llamas?»), иначе по словам — «el / la estudiante» и «la carta»
 * собираются из отдельных слов. Слово фразы сопоставляется слову `ipa`,
 * только если их число совпадает: «Quiero beber.» ↔ «ˈkjeɾo beˈbeɾ».
 * Сначала ищется в самом уроке, потом в остальных (артикли, частые слова).
 */
function vocabularyIpa(lessons: LessonSource[]): (es: string) => string | undefined {
  const phrases = new Map<string, string>()
  const words = new Map<string, string>()
  for (const phrase of lessons.flatMap(phrasesWithIpa)) {
    const key = wordKey(phrase.es)
    if (!phrases.has(key)) phrases.set(key, phrase.ipa)
    const esWords = key.split(/\s+/)
    const ipaWords = phrase.ipa.replaceAll('·', ' ').split(/\s+/).filter(Boolean)
    if (esWords.length !== ipaWords.length) continue
    esWords.forEach((word, i) => {
      if (!words.has(word)) words.set(word, ipaWords[i]!)
    })
  }
  return (es) => {
    const key = wordKey(es)
    const whole = phrases.get(key)
    if (whole) return whole
    // «el / la estudiante», «el programador, la programadora»: разделители как есть
    const parts = es
      .toLowerCase()
      .split(/(\s*[/,]\s*|\s+)/)
      .filter(Boolean)
      .map((part) => (/^\s*[/,]?\s*$/.test(part) ? part : words.get(wordKey(part))))
    return parts.every((part) => part !== undefined) ? parts.join('') : undefined
  }
}

function renderVocabulary(lesson: LessonSource, all: LessonSource[]): string {
  const vocabulary = lesson.newVocabulary ?? []
  if (vocabulary.length === 0) return ''
  const lookup = vocabularyIpa([lesson, ...all.filter((other) => other !== lesson)])
  const rows = vocabulary.map((entry) => {
    const value = entry.ipa ?? lookup(entry.es)
    if (!value) console.warn(`⚠ нет произношения: «${entry.es}» — добавьте ipa в newVocabulary`)
    return `<tr><td class="es">${escape(entry.es)}</td><td>${ipa(value)}</td><td>${escape(entry.ru)}</td></tr>`
  })
  return `<section><h2>Новые слова</h2>
<table class="words vocabulary"><colgroup><col class="c-es"><col class="c-ipa"><col></colgroup>
<thead><tr><th>${escape(lesson.tableHeaders.es)}</th><th>Произношение</th><th>${escape(lesson.tableHeaders.ru)}</th></tr></thead>
${tbody(rows)}</table></section>`
}

function renderOutcome(lesson: LessonSource): string {
  const final = lesson.slides.find((s) => s.type === 'final')
  if (!final || final.bullets.length === 0) return ''
  const bullets = final.bullets.map((b) => `<li>${escape(b)}</li>`).join('')
  const nextText = lesson.kind === 'practice' ? final.nextText : final.nextText.replace(
    /^Урок (\d+)(?:\.([1-9]\d*))?:/,
    (label, value: string, part?: string) => {
      const number = Number(value)
      for (const [level, range] of Object.entries(LEVEL_RANGES)) {
        if (range && number >= range.first && number <= range.last) {
          const planNumber = numberWithPart(number - range.first + 1, part === undefined ? undefined : Number(part))
          return `Урок ${planNumber}${level === 'A0' ? '' : ` (${level})`}:`
        }
      }
      return label
    },
  )
  return `<section class="block"><h2>${escape(final.title)}</h2><ul class="outcome">${bullets}</ul>
<p class="next"><b>${escape(final.nextTitle)}:</b> ${escape(nextText)}</p></section>`
}

/** Своё для полного конспекта; общее — BASE_STYLE в handout-common.ts. */
const STYLE = `
col.c-es { width: 38%; } col.c-ipa { width: 27%; }
td.pronoun { color: var(--text-2); width: 30%; }
.grid td.label { color: var(--text-2); width: 30%; }
.pattern { margin: 1mm 0 2mm; }
.pattern span { display: inline-block; padding: .6mm 2.5mm; border-radius: 1.5mm; margin-right: 1.5mm; }
.pattern .chip { background: var(--chip); color: var(--es); font-weight: 600; }
.pattern .slot { border: 1px dashed var(--rule-strong); color: var(--text-2); }
.pattern .plus { padding: 0 .5mm; color: var(--text-3); }
.rule p.text { margin: 0 0 1.5mm; }
.examples { margin: 0; padding-left: 5mm; }
.examples li { margin-bottom: 1mm; }
col.c-ru { width: 45%; }
.dialogue td.speaker { width: 22mm; font-weight: 600; color: var(--text-2); }
.story-text { margin: 0 0 1.5mm; line-height: 1.6; }
.story-text.es { font-weight: 400; }
.outcome { margin: 0; padding-left: 5mm; }
.next { color: var(--text-2); }
.answers { break-before: page; }
.answers h2 { margin-top: 0; }
`

/** Рассказ практики целиком — после ответов: он дословно повторяет задания. */
function renderStories(lesson: LessonSource): string {
  const runs = runsOf(lesson.slides, 'text')
  if (runs.length === 0) return ''
  return `<section><h2>Рассказ целиком</h2>${runs.map((run) => renderText(run.title, run.slides)).join('')}</section>`
}

/**
 * «уроки 1–4»: от урока после предыдущей практики уровня (или от первого
 * урока уровня) до afterLesson.
 */
function practiceRange(practice: LessonSource, all: LessonSource[]): string {
  const last = practice.afterLesson
  if (last === undefined) return ''
  const previous = all
    .filter((other) => other.level === practice.level && other.number < practice.number)
    .at(-1)?.afterLesson
  const levelStart = LEVEL_RANGES[practice.level]?.first
  const first = previous !== undefined ? previous + 1 : (levelStart ?? last)
  const offset = (levelStart ?? 1) - 1
  const firstInLevel = first - offset
  const lastInLevel = last - offset
  return firstInLevel === lastInLevel ? `урок ${lastInLevel}` : `уроки ${firstInLevel}–${lastInLevel}`
}

function renderPracticeHandout(practice: LessonSource, all: LessonSource[]): string {
  const range = practiceRange(practice, all)
  const meta = `Уровень ${practice.level}, практика ${practice.planLesson}${range ? ` · Повторяем ${range}` : ''}`
  return htmlPage(
    practice,
    palette,
    practice.title,
    STYLE,
    `${renderHeader(practice, meta)}
${renderPractice(practice, false)}
${renderDialogues(practice)}
${renderOutcome(practice)}
${renderPractice(practice, true)}
${renderStories(practice)}`,
  )
}

function renderHandout(lesson: LessonSource, all: LessonSource[]): string {
  const grammar = lesson.newGrammar ?? []
  const meta = lesson.kind === 'thematic'
    ? `Уровень ${lesson.level} · Полный конспект с практикой и ответами`
    : `Уровень ${lesson.level}, урок ${numberWithPart(lesson.planLesson, lesson.part)}${grammar.length > 0 ? ` · Грамматика: ${grammar.map(escape).join(', ')}` : ''}`
  return htmlPage(
    lesson,
    palette,
    lesson.title,
    lesson.handoutPractice?.length ? STYLE + '.answers .practice td { padding-block: .6mm; }' : STYLE,
    `${renderHeader(lesson, meta)}
${renderTheory(lesson)}
${renderHandoutTables(lesson)}
${renderPractice(lesson, false)}
${renderDialogues(lesson)}
${renderVocabulary(lesson, all)}
${renderOutcome(lesson)}
${renderPractice(lesson, true)}`,
  )
}

// --- pdf ---------------------------------------------------------------------

const { lesson } = found
const html = practices
  ? renderPracticeHandout(
      lesson,
      practices.lessons.map((file) => file.lesson),
    )
  : renderHandout(
      lesson,
      lesson.kind === 'thematic' ? [lesson] : lessons.map((file) => file.lesson),
    )
const out = handoutPath(lesson, 'full')
const browser = await chromium.launch()
try {
  await printPdf(browser, lesson, html, out, { pageNumbers: true, html: withHtml, palette })
  console.log(`✓ ${relative(ROOT, out)}`)
} finally {
  await browser.close()
}
