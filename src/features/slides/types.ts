import type { Level } from '../lessons/source'

/**
 * Типы контента урока — то, что получают компоненты. Это НЕ форма JSON:
 * в файле урока нет ни нумерации, ни разбивки на части, ни названия раздела
 * на каждом слайде. Всё это считается при загрузке (features/lessons/derive.ts),
 * а форму самого файла описывает features/lessons/source.ts.
 *
 * Компоненты знают только эти типы, но не сам урок.
 */

import type { SummarySource } from '../lessons/source'

/** Испанская единица: строка таблицы, задание практики, реплика диалога. */
export interface Phrase {
  /** Испанский — переносится из сценария дословно. Может содержать **выделение**. */
  es: string
  /** Перевод. */
  ru: string
  /** Транскрипция в МФА (IPA). Конвенция записи — в features/lessons/source.ts. */
  ipa?: string
}

export interface TableRow extends Phrase {
  expression?: Phrase
}

export interface SlideBase {
  /** Ключ React; если в файле не задан — собирается из типа и номера слайда. */
  id: string
  /** Блоки «ГОВОРИШЬ» из сценария. На слайд не выводятся — только в окно докладчика. */
  notes?: string[]
}

/** Титульный слайд урока. Всё содержимое приходит из метаданных урока. */
export interface TitleSlide extends SlideBase {
  type: 'title'
  course: string
  lessonLabel: string
  level: string
  /** Тема по строкам: каждая — с новой строки, внутри — обычный перенос. */
  topic: string[]
  /** Дополнительные пункты, заданные автором для титульного слайда. */
  agenda?: string[]
}

/** Переходный слайд-заголовок раздела. Номер — по порядку среди разделов. */
export interface SectionSlide extends SlideBase {
  type: 'section'
  number: string
  title: string
  /** Короткая подпись под заголовком (например, инструкция к блоку практики). */
  hint?: string
}

/** Таблица фраз: строки открываются по одной. Не более 5 строк. */
export interface TableSlide extends SlideBase {
  type: 'table'
  title: string
  /** [1, 2] → «1/2» в углу, когда раздел разрезан на несколько слайдов. */
  part?: [number, number]
  /** Подписи колонок: испанская и перевод. Подпись транскрипции — у вьюхи. */
  headers: { es: string; ru: string }
  rows: TableRow[]
}

/** Правило: формула конструкции, пояснение, примеры по одному. */
export interface RuleSlide extends SlideBase {
  type: 'rule'
  title: string
  /** ["quiero", "+", "инфинитив"]: "+" — знак, остальное — плашки. */
  pattern: string[]
  text?: string
  examples: Phrase[]
}

/** Строка спряжения. `es` = stem + ending — собирается при загрузке. */
export interface ConjugationRow extends Phrase {
  pronoun: string
  stem: string
  ending: string
}

/** Спряжение: до 6 строк, открываются по одной, окончания подсвечены. */
export interface ConjugationSlide extends SlideBase {
  type: 'conjugation'
  verb: string
  ru: string
  rows: ConjugationRow[]
}

export interface VerbForm {
  stem: string
  ending: string
  ipa?: string
}

/** Строка сравнения спряжений: формы по порядку `verbs`. */
export interface ConjugationCompareRow {
  pronoun: string
  forms: VerbForm[]
}

/** Спряжение двух глаголов рядом: до 6 строк, открываются по одной. */
export interface ConjugationCompareSlide extends SlideBase {
  type: 'conjugationCompare'
  title: string
  verbs: { verb: string; ru: string }[]
  rows: ConjugationCompareRow[]
}

/** Пункт сравнения: у неверного варианта перевода может не быть. */
export interface CompareItem {
  es: string
  ru?: string
  ipa?: string
}

export interface CompareSide {
  label: string
  /** wrong — ✗ и зачёркивание, right — ✓, без tone — нейтрально. */
  tone?: 'wrong' | 'right'
  items: CompareItem[]
}

/** Сравнение в две колонки; пункты — парами по строкам, строка за шаг. */
export interface CompareSlide extends SlideBase {
  type: 'compare'
  title: string
  left: CompareSide
  right: CompareSide
}

export interface PracticePhrase extends Phrase {
  /** Уточнение к заданию: «вежливо». */
  hint?: string
  /** Другие правильные ответы. */
  alternatives?: string[]
}

/** Практика: русская фраза → таймер паузы → испанский вариант. */
export interface PracticeSlide extends SlideBase {
  type: 'practice'
  /** «Разминка», «Две фразы подряд», «Посложнее» — метка в углу. */
  group: string
  index: number
  total: number
  /** Одна фраза: `ru` (+ `hint`) — задание, `es`, `alternatives` и `ipa` — ответ. */
  phrase: PracticePhrase
  /** Длительность паузы, мс: слайд → группа → по длине фразы. */
  pauseMs: number
}

export interface DialogueLine extends Phrase {
  speaker: string
}

/** Диалог: реплики появляются построчно. */
export interface DialogueSlide extends SlideBase {
  type: 'dialogue'
  title: string
  part?: [number, number]
  lines: DialogueLine[]
}

/** Связный текст: испанский абзацем, перевод абзацем под ним, по предложению на шаг. */
export interface TextSlide extends SlideBase {
  type: 'text'
  title: string
  part?: [number, number]
  sentences: Phrase[]
}

/** Финальная заставка. */
export interface FinalSlide extends SlideBase {
  type: 'final'
  title: string
  bullets: string[]
  nextTitle: string
  nextText: string
  outro?: string
}

export type Slide =
  | TitleSlide
  | SectionSlide
  | TableSlide
  | RuleSlide
  | ConjugationSlide
  | ConjugationCompareSlide
  | CompareSlide
  | PracticeSlide
  | DialogueSlide
  | TextSlide
  | FinalSlide

export type SlideType = Slide['type']

export interface Speaker {
  name: string
  /** CSS-цвет реплик — назначается по порядку, в файле урока его нет. */
  color: string
}

export interface Lesson {
  /** Ключ реестра и часть адреса: урок `#/lesson/1/0/0`, практика `#/lesson/p1/0/0`. */
  id: string
  kind: 'lesson' | 'practice'
  /** Сквозной номер в курсе — урока или практики, у них своя нумерация. */
  number: number
  part?: number
  /** Только у практики: урок, после которого она стоит. */
  afterLesson?: number
  level: Level
  /** Номер внутри уровня — как в плане курса. */
  planLesson: number
  title: string
  summary?: SummarySource
  speakers: Record<string, Speaker>
  slides: Slide[]
  sections: { title: string; slideIndex: number }[]
}
