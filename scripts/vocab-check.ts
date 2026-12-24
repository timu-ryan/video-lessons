/**
 * Нет ли в уроке N слов, которые ещё не вводились: `npm run vocab:check -- N`.
 * Практический урок: `npm run vocab:check -- pN` — известно всё из уроков
 * до afterLesson включительно, своих новых слов у практики нет.
 * Тематический урок: `npm run vocab:check -- tN` — материал только этого урока.
 *
 * Эвристика, поэтому только предупреждения и код выхода 0.
 *
 * Известные формы — всё, что введено до этой части включительно:
 *   - `es` из newVocabulary — с артиклем и без; у существительных
 *     и прилагательных — множественное число, у прилагательных на -o —
 *     ещё -a и -as;
 *   - у глаголов — инфинитив и шесть форм настоящего времени правильного
 *     спряжения по окончанию -ar / -er / -ir;
 *   - формы из слайдов conjugation и conjugationCompare (stem + ending);
 *   - слова из `es` строк table.
 *
 * Проверяется `es` и `alternatives` в rule, practice, dialogue, compare, text.
 * Имена собственные — в tools/vocab-ignore.txt.
 *
 * Адрес находки — тип слайда и номер фразы этого типа по порядку в уроке:
 * practice-14 — четырнадцатое задание, dialogue-05 — пятая реплика,
 * rule-04 — четвёртый пример, compare-07 — седьмая строка сравнения,
 * text-03 — третье предложение текста.
 *
 * Если есть extras/lesson-NN.json — отдельным разделом проверяются и
 * допматериалы (extraTexts в extras.ts). Для них известны ещё выражения
 * и глоссарии допматериалов уроков ≤ N: подписчики их уже видели. В словарь
 * курса эти слова не входят, и уроки на них не опираются.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareLessonNumbers, matchesLessonNumber, numberWithPart, parseLessonNumber } from '../src/features/lessons/numbering.ts'
import type { LessonSource, VocabularyEntrySource } from '../src/features/lessons/source.ts'
import { type ExtraSource, extraTexts, loadExtras } from './extras.ts'
import { collator, loadLessons, loadPractices, loadThematicLessons, ROOT, tokenize, withoutArticle } from './lessons.ts'

const IGNORE_FILE = join(ROOT, 'tools', 'vocab-ignore.txt')

const ENDINGS = {
  ar: ['o', 'as', 'a', 'amos', 'áis', 'an'],
  er: ['o', 'es', 'e', 'emos', 'éis', 'en'],
  ir: ['o', 'es', 'e', 'imos', 'ís', 'en'],
} as const

const arg = process.argv[2] ?? ''
const isPractice = /^p\d+$/i.test(arg)
const isThematic = /^t\d+$/i.test(arg)
const target = parseLessonNumber(isPractice || isThematic ? arg.slice(1) : arg)
if (!target) {
  console.error('Использование: npm run vocab:check -- <номер урока> | p<номер практики> | t<номер тематического урока>')
  process.exit(1)
}

const { lessons, errors } = isThematic ? { lessons: [], errors: [] } : loadLessons()
for (const error of errors) console.warn(`! пропущен: ${error}`)

const series = isPractice ? loadPractices() : isThematic ? loadThematicLessons() : undefined
for (const error of series?.errors ?? []) console.warn(`! пропущен: ${error}`)
const current = (series?.lessons ?? lessons).find(({ lesson }) => matchesLessonNumber(lesson, target))?.lesson
const seriesLabel = isPractice ? 'Практика' : isThematic ? 'Тематический урок' : 'Урок'
if (!current) {
  console.error(`${seriesLabel} ${numberWithPart(target.number, target.part)}: нет среди загруженных lessons/*.json`)
  process.exit(1)
}
const number = numberWithPart(current.number, current.part)
const label = `${seriesLabel} ${number}`

const ignored = new Set(
  readFileSync(IGNORE_FILE, 'utf8')
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line !== '' && !line.startsWith('#')),
)

const known = new Set<string>()
if (isThematic) {
  addKnown(current)
} else {
  for (const { lesson } of lessons) {
    if (current.afterLesson === undefined
      ? compareLessonNumbers(lesson, current) <= 0
      : lesson.number <= current.afterLesson) addKnown(lesson)
  }
}

const lessonPhrases: { where: string; texts: string[] }[] = []
const counters = new Map<string, number>()
for (const slide of current.slides) {
  const texts: string[][] = (() => {
    switch (slide.type) {
      case 'rule':
        return slide.examples.map((p) => [p.es])
      case 'practice':
        return [[slide.phrase.es, ...(slide.phrase.alternatives ?? [])]]
      case 'dialogue':
        return slide.lines.map((line) => [line.es])
      case 'text':
        return slide.sentences.map((sentence) => [sentence.es])
      case 'compare': {
        // Пункты идут парами по строкам — адрес у строки один.
        const rows = Math.max(slide.left.items.length, slide.right.items.length)
        return Array.from({ length: rows }, (_, i) =>
          [slide.left.items[i]?.es, slide.right.items[i]?.es].filter((es) => es !== undefined),
        )
      }
      default:
        return []
    }
  })()
  for (const phrase of texts) {
    const n = (counters.get(slide.type) ?? 0) + 1
    counters.set(slide.type, n)
    lessonPhrases.push({ where: `${slide.type}-${String(n).padStart(2, '0')}`, texts: phrase })
  }
}
for (const group of current.handoutPractice ?? []) {
  group.tasks.forEach((task, i) => {
    lessonPhrases.push({
      where: `конспект «${group.name}» ${i + 1}`,
      texts: [task.es, ...(task.alternatives ?? [])],
    })
  })
}
report(label, unknownWords(lessonPhrases, known))

const { extras, errors: extraErrors } = isThematic
  ? loadExtras([current], 'thematic')
  : loadExtras(lessons.map(({ lesson }) => lesson))
for (const error of extraErrors) console.warn(`! пропущен: ${error}`)
const extra = isPractice ? undefined : extras.find(({ lesson }) => lesson === current)?.extra
if (extra) {
  const knownInExtras = new Set(known)
  for (const earlier of extras) {
    if (compareLessonNumbers(earlier.lesson, current) <= 0) {
      extraWords(earlier.extra).forEach((w) => knownInExtras.add(w))
    }
  }
  report(`Доп. материалы урока ${number}`, unknownWords(extraTexts(extra), knownInExtras))
}

/** Слово → адреса, где встретилось, в порядке урока. */
function unknownWords(
  phrases: { where: string; texts: string[] }[],
  knownWords: Set<string>,
): Map<string, string[]> {
  const unknown = new Map<string, string[]>()
  for (const { where, texts } of phrases) {
    for (const word of new Set(texts.flatMap(tokenize))) {
      if (knownWords.has(word) || ignored.has(word)) continue
      const places = unknown.get(word) ?? []
      if (!places.includes(where)) places.push(where)
      unknown.set(word, places)
    }
  }
  return unknown
}

function report(title: string, unknown: Map<string, string[]>): void {
  if (unknown.size === 0) {
    console.log(`✓ ${title}: все слова известны`)
    return
  }
  console.warn(`${title}: слов, которые не вводились раньше, — ${unknown.size}`)
  for (const word of [...unknown.keys()].sort(collator.compare)) {
    console.warn(`  ${word} — ${unknown.get(word)!.join(', ')}`)
  }
}

/** Бонусные слова допматериалов: выражения и глоссарий истории — без артиклей. */
function extraWords(extra: ExtraSource): string[] {
  return [...extra.expressions, ...(extra.story.glossary ?? [])].flatMap((p) => tokenize(withoutArticle(p.es)))
}

// --- известные формы -----------------------------------------------------------

function addKnown(lesson: LessonSource): void {
  for (const entry of lesson.newVocabulary ?? []) addEntry(entry)
  for (const slide of lesson.slides) {
    if (slide.type === 'conjugation') {
      for (const row of slide.rows) tokenize(row.stem + row.ending).forEach(add)
    }
    if (slide.type === 'conjugationCompare') {
      for (const form of slide.rows.flatMap((row) => row.forms)) tokenize(form.stem + form.ending).forEach(add)
    }
    if (slide.type === 'table') {
      for (const row of slide.rows) {
        tokenize(row.es).forEach(add)
        if (row.expression) tokenize(row.expression.es).forEach(add)
      }
    }
  }
}

function addEntry({ es, pos }: VocabularyEntrySource): void {
  tokenize(es).forEach(add)
  const base = tokenize(withoutArticle(es))
  const [word] = base
  if (base.length !== 1 || !word) return

  if (pos === 'noun' || pos === 'adj') {
    add(plural(word))
    if (pos === 'adj' && word.endsWith('o')) {
      add(`${word.slice(0, -1)}a`)
      add(`${word.slice(0, -1)}as`)
    }
  }
  if (pos === 'verb') {
    // Возвратный инфинитив (llamarse) спрягается по основе без -se.
    const infinitive = /[aei]rse$/.test(word) ? word.slice(0, -2) : word
    const group = infinitive.slice(-2) as keyof typeof ENDINGS
    if (group in ENDINGS) {
      const stem = infinitive.slice(0, -2)
      add(infinitive)
      for (const ending of ENDINGS[group]) add(stem + ending)
    }
  }
}

/** Множественное число: -s после гласной, -es после согласной, z → ces. */
function plural(word: string): string {
  if (/[aeiouáéó]$/.test(word)) return `${word}s`
  if (word.endsWith('z')) return `${word.slice(0, -1)}ces`
  // Ударение переходит на другой слог: inglés → ingleses, canción → canciones.
  const unstressed = word.replace(/[áéíóú](?=[ns]$)/, (v) => v.normalize('NFD')[0]!)
  return `${unstressed}es`
}

function add(form: string): void {
  known.add(form)
}
