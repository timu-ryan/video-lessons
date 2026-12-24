import { hasUnclosedMark, plainText } from '../slides/markup'
import { parseLessonNumber } from './numbering'
import type {
  DialogueLineSource,
  LessonSource,
  SlideSource,
} from './source'
import { LEVELS, PARTS_OF_SPEECH, PRACTICE_SLIDE_TYPES, SCHEMA_VERSION } from './source'

/**
 * Разбор урока из JSON. Данные лежат вне TypeScript, поэтому опечатку
 * в поле компилятор уже не поймает — ловим здесь, при загрузке, и падаем
 * с адресом ошибки (файл → слайд → поле), а не тихо рисуем пустой слайд.
 */

/** Обязательные поля каждого типа слайда, помимо необязательных id/notes. */
const SLIDE_FIELDS = {
  title: [],
  section: ['title'],
  table: ['title', 'rows'],
  rule: ['title', 'pattern', 'examples'],
  conjugation: ['verb', 'ru', 'rows'],
  conjugationCompare: ['title', 'verbs', 'rows'],
  compare: ['title', 'left', 'right'],
  practice: ['group', 'phrase'],
  dialogue: ['title', 'lines'],
  text: ['title', 'sentences'],
  final: ['title', 'bullets', 'nextTitle', 'nextText'],
} as const satisfies Record<SlideSource['type'], readonly string[]>

const COMPARE_TONES = ['wrong', 'right']

/** Сколько помещается в холст 1920×1080 — по типам слайдов. */
const MAX_TABLE_ROWS = 5
const MAX_TABLE_EXPRESSIONS = 2
const MAX_TABLE_STANDALONE_EXAMPLES = 2
const MAX_CONJUGATION_ROWS = 6
/** Две колонки форм рядом с местоимением — третья в ширину уже не входит. */
const COMPARED_VERBS = 2
const MAX_RULE_EXAMPLES = 3
const MAX_COMPARE_ITEMS = 3
const MAX_ALTERNATIVES = 2
/**
 * Текст идёт абзацем, поэтому место съедают знаки, а не строки. Знаки без `**`,
 * с пробелами между предложениями. 380 знаков испанского и 430 перевода
 * доходят ровно до нижнего поля — лимит на строку меньше, с запасом на перенос.
 */
const MAX_TEXT_SENTENCES = 10
const MAX_TEXT_CHARS = { es: 360, ru: 420 }

/** Краткий конспект должен уместиться на одну страницу A4. */
const SUMMARY_PHRASES = { min: 6, max: 10 }
const SUMMARY_PRACTICE = { min: 3, max: 5 }

export class LessonError extends Error {
  constructor(where: string, message: string) {
    super(`${where}: ${message}`)
  }
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function str(where: string, host: Record<string, unknown>, key: string): string {
  const value = host[key]
  if (typeof value !== 'string' || value === '') {
    throw new LessonError(where, `поле «${key}» должно быть непустой строкой`)
  }
  return value
}

export function optStr(where: string, host: Record<string, unknown>, key: string): void {
  if (host[key] !== undefined) str(where, host, key)
}

/** Непустой массив не длиннее max — с понятной ошибкой в обоих случаях. */
export function list(where: string, host: Record<string, unknown>, key: string, max?: number): unknown[] {
  const value = host[key]
  if (!Array.isArray(value) || value.length === 0) {
    throw new LessonError(where, `«${key}» должно быть непустым массивом`)
  }
  if (max !== undefined && value.length > max) {
    throw new LessonError(where, `в «${key}» элементов: ${value.length}, в холст помещается ${max}`)
  }
  return value
}

/** Парность `**` в строке с выделением нового. */
export function marks(where: string, host: Record<string, unknown>, key: string): void {
  const value = host[key]
  if (typeof value === 'string' && hasUnclosedMark(value)) {
    throw new LessonError(where, `в «${key}» не закрыто выделение **: «${value}»`)
  }
}

interface PhraseRules {
  /** Транскрипция обязательна: таблицы новых слов и все фразы уровня A0. */
  ipa: boolean
  /** Перевод обязателен везде, кроме пунктов сравнения. */
  ru?: boolean
}

export function phrase(where: string, value: unknown, rules: PhraseRules): Record<string, unknown> {
  if (!isObject(value)) throw new LessonError(where, 'фраза должна быть объектом')
  str(where, value, 'es')
  if (rules.ru === false) optStr(where, value, 'ru')
  else str(where, value, 'ru')
  if (rules.ipa) str(where, value, 'ipa')
  if (value.ipa !== undefined && typeof value.ipa !== 'string') {
    throw new LessonError(where, 'поле «ipa» должно быть строкой')
  }
  marks(where, value, 'es')
  marks(where, value, 'ru')
  return value
}

/** Форма глагола: stem + ending, у неправильной формы основа может быть пустой. */
function verbForm(where: string, value: Record<string, unknown>, ipa: boolean): void {
  for (const key of ['stem', 'ending'] as const) {
    if (typeof value[key] !== 'string') {
      throw new LessonError(where, `поле «${key}» должно быть строкой (можно пустой)`)
    }
  }
  if (`${String(value.stem)}${String(value.ending)}` === '') {
    throw new LessonError(where, 'stem и ending пусты одновременно — формы нет')
  }
  if (ipa) str(where, value, 'ipa')
  else optStr(where, value, 'ipa')
}

function conjugationRow(where: string, value: unknown, ipa: boolean): void {
  if (!isObject(value)) throw new LessonError(where, 'строка спряжения должна быть объектом')
  str(where, value, 'pronoun')
  str(where, value, 'ru')
  verbForm(where, value, ipa)
}

function conjugationCompare(where: string, value: Record<string, unknown>, ipa: boolean): void {
  str(where, value, 'title')
  const verbs = list(where, value, 'verbs')
  if (verbs.length !== COMPARED_VERBS) {
    throw new LessonError(where, `в «verbs» глаголов: ${verbs.length}, нужно ровно ${COMPARED_VERBS}`)
  }
  verbs.forEach((verb, i) => {
    if (!isObject(verb)) throw new LessonError(`${where}, verbs[${i}]`, 'глагол должен быть объектом')
    str(`${where}, verbs[${i}]`, verb, 'verb')
    str(`${where}, verbs[${i}]`, verb, 'ru')
  })
  list(where, value, 'rows', MAX_CONJUGATION_ROWS).forEach((row, i) => {
    const at = `${where}, строка ${i}`
    if (!isObject(row)) throw new LessonError(at, 'строка спряжения должна быть объектом')
    str(at, row, 'pronoun')
    const forms = list(at, row, 'forms')
    if (forms.length !== verbs.length) {
      throw new LessonError(at, `в «forms» форм: ${forms.length}, а глаголов в «verbs»: ${verbs.length}`)
    }
    forms.forEach((form, j) => {
      if (!isObject(form)) throw new LessonError(`${at}, forms[${j}]`, 'форма должна быть объектом')
      verbForm(`${at}, forms[${j}]`, form, ipa)
    })
  })
}

function compareSide(where: string, value: unknown): void {
  if (!isObject(value)) throw new LessonError(where, 'колонка сравнения должна быть объектом')
  str(where, value, 'label')
  if (value.tone !== undefined && !COMPARE_TONES.includes(value.tone as string)) {
    throw new LessonError(
      where,
      `неизвестный tone «${String(value.tone)}», ожидался один из ${COMPARE_TONES.join(', ')}`,
    )
  }
  list(where, value, 'items', MAX_COMPARE_ITEMS).forEach((item, i) =>
    phrase(`${where}, пункт ${i}`, item, { ipa: false, ru: false }),
  )
}

function slide(file: string, index: number, value: unknown, levelA0: boolean): SlideSource {
  if (!isObject(value)) {
    throw new LessonError(`${file}, слайд ${index}`, 'слайд должен быть объектом')
  }

  const type = str(`${file}, слайд ${index}`, value, 'type')
  const where = `${file}, слайд ${index} (${type}${value.id ? ` «${String(value.id)}»` : ''})`
  const fields = SLIDE_FIELDS[type as SlideSource['type']] as readonly string[] | undefined
  if (!fields) {
    throw new LessonError(
      where,
      `неизвестный type «${type}», ожидался один из ${Object.keys(SLIDE_FIELDS).join(', ')}`,
    )
  }
  for (const key of fields) {
    if (value[key] === undefined) throw new LessonError(where, `нет обязательного поля «${key}»`)
  }

  if (type === 'table') {
    const rows = list(where, value, 'rows', MAX_TABLE_ROWS)
    let expressions = 0
    rows.forEach((row, i) => {
      const at = `${where}, строка ${i}`
      const { expression } = phrase(at, row, { ipa: true })
      if (expression === undefined) return
      phrase(`${at}, expression`, expression, { ipa: true })
      if (i !== expressions) throw new LessonError(at, 'сочетания с примерами идут перед отдельными предложениями')
      expressions++
    })
    if (expressions > MAX_TABLE_EXPRESSIONS) {
      throw new LessonError(where, `сочетаний ${expressions}, допустимо до ${MAX_TABLE_EXPRESSIONS}`)
    }
    if (expressions > 0 && rows.length - expressions > MAX_TABLE_STANDALONE_EXAMPLES) {
      throw new LessonError(where, `после сочетаний допустимо до ${MAX_TABLE_STANDALONE_EXAMPLES} отдельных предложений`)
    }
    if (value.headers !== undefined && !isObject(value.headers)) {
      throw new LessonError(where, 'headers — объект с полями es и/или ru')
    }
  }

  if (type === 'title' && value.topic !== undefined) {
    list(where, value, 'topic').forEach((line, i) => {
      if (typeof line !== 'string' || line === '') {
        throw new LessonError(`${where}, topic[${i}]`, 'строка темы — непустая строка')
      }
    })
  }

  if (type === 'rule') {
    str(where, value, 'title')
    list(where, value, 'pattern').forEach((token, i) => {
      if (typeof token !== 'string' || token === '') {
        throw new LessonError(`${where}, pattern[${i}]`, 'элемент формулы — непустая строка')
      }
    })
    optStr(where, value, 'text')
    list(where, value, 'examples', MAX_RULE_EXAMPLES).forEach((example, i) =>
      phrase(`${where}, пример ${i}`, example, { ipa: levelA0 }),
    )
  }

  if (type === 'conjugation') {
    str(where, value, 'verb')
    str(where, value, 'ru')
    list(where, value, 'rows', MAX_CONJUGATION_ROWS).forEach((row, i) =>
      conjugationRow(`${where}, строка ${i}`, row, levelA0),
    )
  }

  if (type === 'conjugationCompare') conjugationCompare(where, value, levelA0)

  if (type === 'compare') {
    str(where, value, 'title')
    compareSide(`${where}, left`, value.left)
    compareSide(`${where}, right`, value.right)
  }

  if (type === 'practice') {
    const p = phrase(`${where}, phrase`, value.phrase, { ipa: levelA0 })
    optStr(`${where}, phrase`, p, 'hint')
    alternatives(where, p)
    if (value.pauseMs !== undefined && (typeof value.pauseMs !== 'number' || value.pauseMs <= 0)) {
      throw new LessonError(where, 'pauseMs — число больше нуля')
    }
  }

  if (type === 'dialogue') {
    list(where, value, 'lines').forEach((line, i) => {
      phrase(`${where}, реплика ${i}`, line, { ipa: false })
      str(`${where}, реплика ${i}`, line as Record<string, unknown>, 'speaker')
    })
  }

  if (type === 'text') {
    str(where, value, 'title')
    const sentences = list(where, value, 'sentences', MAX_TEXT_SENTENCES).map((sentence, i) =>
      phrase(`${where}, предложение ${i}`, sentence, { ipa: false }),
    )
    for (const key of ['es', 'ru'] as const) {
      const chars = sentences.map((sentence) => plainText(sentence[key] as string)).join(' ').length
      if (chars > MAX_TEXT_CHARS[key]) {
        throw new LessonError(
          where,
          `в «${key}» знаков: ${chars}, в холст помещается ${MAX_TEXT_CHARS[key]} — разрежьте на слайды с тем же title`,
        )
      }
    }
  }

  if (value.id !== undefined && typeof value.id !== 'string') {
    throw new LessonError(where, 'поле «id» должно быть строкой')
  }

  return value as unknown as SlideSource
}

function vocabulary(file: string, raw: Record<string, unknown>): void {
  if (raw.newVocabulary !== undefined) {
    if (!Array.isArray(raw.newVocabulary)) throw new LessonError(file, 'newVocabulary — массив')
    for (const [i, entry] of raw.newVocabulary.entries()) {
      const where = `${file}, newVocabulary[${i}]`
      if (!isObject(entry)) throw new LessonError(where, 'запись словаря должна быть объектом')
      str(where, entry, 'es')
      str(where, entry, 'ru')
      optStr(where, entry, 'ipa')
      if (!(PARTS_OF_SPEECH as readonly string[]).includes(entry.pos as string)) {
        throw new LessonError(
          where,
          `неизвестный pos «${String(entry.pos)}», ожидался один из ${PARTS_OF_SPEECH.join(', ')}`,
        )
      }
    }
  }
  if (raw.newGrammar !== undefined) {
    if (!Array.isArray(raw.newGrammar)) throw new LessonError(file, 'newGrammar — массив строк')
    raw.newGrammar.forEach((item, i) => {
      if (typeof item !== 'string' || item === '') {
        throw new LessonError(`${file}, newGrammar[${i}]`, 'должна быть непустая строка')
      }
    })
  }
}

/**
 * Практический урок: имя practice-NN.json ⇔ kind: "practice", есть afterLesson,
 * новых слов и грамматики нет. Типы слайдов проверяются ниже, вместе со слайдами.
 */
function practiceFields(file: string, raw: Record<string, unknown>): void {
  if (raw.kind !== 'practice') {
    if (raw.afterLesson !== undefined) throw new LessonError(file, 'afterLesson бывает только у практики')
    return
  }

  if (!Number.isInteger(raw.afterLesson) || (raw.afterLesson as number) <= 0) {
    throw new LessonError(file, 'afterLesson — сквозной номер урока, после которого стоит практика')
  }
  for (const key of ['newVocabulary', 'newGrammar'] as const) {
    const value = raw[key]
    if (value !== undefined && (!Array.isArray(value) || value.length > 0)) {
      throw new LessonError(file, `в практике нет нового: ${key} — пустой массив или нет поля`)
    }
  }
}

export function count(where: string, items: unknown[], key: string, range: { min: number; max: number }): void {
  if (items.length < range.min || items.length > range.max) {
    throw new LessonError(where, `в «${key}» элементов: ${items.length}, нужно от ${range.min} до ${range.max}`)
  }
}

export function alternatives(where: string, p: Record<string, unknown>): void {
  if (p.alternatives === undefined) return
  list(where, p, 'alternatives', MAX_ALTERNATIVES).forEach((alt, i) => {
    if (typeof alt !== 'string' || alt === '') {
      throw new LessonError(`${where}, alternatives[${i}]`, 'вариант ответа — непустая строка')
    }
    if (hasUnclosedMark(alt)) {
      throw new LessonError(`${where}, alternatives[${i}]`, `не закрыто выделение **: «${alt}»`)
    }
  })
}

function summary(file: string, raw: Record<string, unknown>): void {
  if (raw.summary === undefined) return
  const where = `${file}, summary`
  if (!isObject(raw.summary)) throw new LessonError(where, 'summary должен быть объектом')
  const value = raw.summary

  const phrases = list(where, value, 'phrases')
  count(where, phrases, 'phrases', SUMMARY_PHRASES)
  phrases.forEach((p, i) => phrase(`${where}, phrases[${i}]`, p, { ipa: false }))

  str(where, value, 'rule')
  marks(where, value, 'rule')

  if (!isObject(value.mistake)) throw new LessonError(where, 'mistake — объект { wrong, right }')
  for (const side of ['wrong', 'right'] as const) {
    const at = `${where}, mistake.${side}`
    const p = phrase(at, value.mistake[side], { ipa: false, ru: false })
    optStr(at, p, 'label')
  }

  const practice = list(where, value, 'practice')
  count(where, practice, 'practice', SUMMARY_PRACTICE)
  practice.forEach((item, i) => {
    const at = `${where}, practice[${i}]`
    const p = phrase(at, item, { ipa: false })
    optStr(at, p, 'hint')
    alternatives(at, p)
  })
}

function handoutTables(file: string, raw: Record<string, unknown>): void {
  if (raw.handoutTables === undefined) return
  if (!Array.isArray(raw.handoutTables)) throw new LessonError(file, 'handoutTables — массив таблиц')
  raw.handoutTables.forEach((table, t) => {
    const where = `${file}, handoutTables[${t}]`
    if (!isObject(table)) throw new LessonError(where, 'таблица должна быть объектом')
    str(where, table, 'title')
    const columns = list(where, table, 'columns')
    columns.forEach((column, i) => {
      if (typeof column !== 'string' || column === '') {
        throw new LessonError(`${where}, columns[${i}]`, 'подпись колонки — непустая строка')
      }
    })
    list(where, table, 'rows').forEach((row, r) => {
      const at = `${where}, rows[${r}]`
      if (!isObject(row)) throw new LessonError(at, 'строка должна быть объектом { label, cells }')
      str(at, row, 'label')
      const cells = list(at, row, 'cells')
      if (cells.length !== columns.length) {
        throw new LessonError(at, `ячеек: ${cells.length}, а колонок: ${columns.length}`)
      }
      cells.forEach((cell, i) => phrase(`${at}, cells[${i}]`, cell, { ipa: false, ru: false }))
    })
  })
}

/**
 * @param file имя файла — попадает в текст ошибки
 */
export function parseLesson(file: string, raw: unknown): LessonSource {
  const name = /^(lesson|practice|thematic)-(\d+(?:\.[1-9]\d*)?)\.json$/.exec(file)
  const expected = parseLessonNumber(name?.[2] ?? '')
  if (!expected || (name?.[1] !== 'lesson' && expected.part !== undefined)) {
    throw new LessonError(file, 'имя не по шаблону lesson-NN.json, lesson-NN.P.json, practice-NN.json или thematic-NN.json')
  }
  if (!isObject(raw)) throw new LessonError(file, 'на верхнем уровне ожидался объект урока')
  const expectedKind = name?.[1] === 'lesson' ? undefined : name?.[1]
  if (raw.kind !== expectedKind) {
    throw new LessonError(file, expectedKind ? `нужен kind: "${expectedKind}"` : 'у обычного урока нет поля kind')
  }

  if (raw.schemaVersion !== SCHEMA_VERSION) {
    throw new LessonError(
      file,
      `schemaVersion = ${String(raw.schemaVersion)}, приложение понимает ${SCHEMA_VERSION}`,
    )
  }
  if (raw.number !== expected.number) {
    throw new LessonError(
      file,
      `number = ${String(raw.number)}, а имя файла обещает ${expected.number}`,
    )
  }
  if (raw.part !== expected.part) {
    throw new LessonError(file, `part = ${String(raw.part)}, а имя файла обещает ${expected.part ?? 'урок целиком'}`)
  }
  if (!(LEVELS as readonly string[]).includes(raw.level as string)) {
    throw new LessonError(
      file,
      `неизвестный level «${String(raw.level)}», ожидался один из ${LEVELS.join(', ')}`,
    )
  }
  if (!Number.isInteger(raw.planLesson) || (raw.planLesson as number) <= 0) {
    throw new LessonError(file, 'planLesson — номер урока внутри уровня, целое больше нуля')
  }
  if (raw.kind === 'thematic' && raw.planLesson !== raw.number) {
    throw new LessonError(file, 'у тематического урока planLesson равен number')
  }
  practiceFields(file, raw)
  const isPractice = raw.kind === 'practice'
  const levelA0 = raw.level === 'A0'

  str(file, raw, 'title')
  str(file, raw, 'course')
  vocabulary(file, raw)
  summary(file, raw)
  handoutTables(file, raw)
  if (raw.handoutPractice !== undefined) {
    list(file, raw, 'handoutPractice').forEach((group, i) => {
      const where = `${file}, handoutPractice[${i}]`
      if (!isObject(group)) throw new LessonError(where, 'ожидалась группа заданий')
      str(where, group, 'name')
      list(where, group, 'tasks').forEach((item, j) => {
        const at = `${where}, tasks[${j}]`
        const p = phrase(at, item, { ipa: false })
        optStr(at, p, 'hint')
        alternatives(at, p)
      })
    })
  }

  if (!isObject(raw.speakers)) throw new LessonError(file, 'нет объекта speakers')
  for (const [key, name] of Object.entries(raw.speakers)) {
    if (typeof name !== 'string' || name === '') {
      throw new LessonError(file, `говорящий «${key}»: имя должно быть непустой строкой`)
    }
  }

  if (!isObject(raw.tableHeaders)) throw new LessonError(file, 'нет объекта tableHeaders')
  str(`${file}, tableHeaders`, raw.tableHeaders, 'es')
  str(`${file}, tableHeaders`, raw.tableHeaders, 'ru')

  if (!Array.isArray(raw.practiceGroups)) throw new LessonError(file, 'нет массива practiceGroups')
  for (const [i, group] of raw.practiceGroups.entries()) {
    if (!isObject(group)) throw new LessonError(file, `practiceGroups[${i}] — не объект`)
    str(`${file}, practiceGroups[${i}]`, group, 'name')
    if (group.pauseMs !== undefined && (typeof group.pauseMs !== 'number' || group.pauseMs <= 0)) {
      throw new LessonError(
        `${file}, группа «${String(group.name)}»`,
        'pauseMs — число больше нуля или не задан (тогда пауза по длине фразы)',
      )
    }
  }
  const groupNames = new Set(raw.practiceGroups.map((g: Record<string, unknown>) => g.name))

  if (!Array.isArray(raw.slides) || raw.slides.length === 0) {
    throw new LessonError(file, 'нет слайдов')
  }
  const slides = raw.slides.map((value, index) => slide(file, index, value, levelA0))

  // --- связи между частями урока -------------------------------------------

  const ids = new Set<string>()
  for (const [index, s] of slides.entries()) {
    if (s.id !== undefined) {
      if (ids.has(s.id)) throw new LessonError(file, `повторяется id слайда «${s.id}»`)
      ids.add(s.id)
    }

    if (isPractice && !(PRACTICE_SLIDE_TYPES as readonly string[]).includes(s.type)) {
      throw new LessonError(
        `${file}, слайд ${index}`,
        `в практическом уроке нет теории: «${s.type}» нельзя, можно ${PRACTICE_SLIDE_TYPES.join(', ')}`,
      )
    }

    if (s.type === 'title' && s.topic && s.topic.join(' ') !== raw.title) {
      throw new LessonError(
        `${file}, слайд ${index}`,
        `topic через пробел — «${s.topic.join(' ')}», а title урока — «${String(raw.title)}»: это должна быть одна тема, разбитая на строки`,
      )
    }

    if (s.type === 'practice' && !groupNames.has(s.group)) {
      throw new LessonError(
        `${file}, слайд ${index}`,
        `группа «${s.group}» не описана в practiceGroups`,
      )
    }

    if (s.type === 'dialogue') {
      for (const line of s.lines as DialogueLineSource[]) {
        if (!(line.speaker in (raw.speakers as Record<string, string>))) {
          throw new LessonError(
            `${file}, слайд ${index}`,
            `говорящий «${line.speaker}» не описан в speakers`,
          )
        }
      }
    }
  }

  return raw as unknown as LessonSource
}
