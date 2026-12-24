/**
 * Форма файла урока — то, что лежит в lessons/lesson-NN.json.
 *
 * Правило одно: в файле нет ничего, что можно вычислить. Нумерация практики
 * и ошибок, разбивка раздела на «1/2», название раздела на каждом слайде,
 * оглавление на титуле, длительность паузы — всё это считает derive.ts
 * по порядку слайдов. Вставка фразы в середину урока ничего не ломает.
 *
 * ────────────────────────────────────────────────────────────────────────
 * НУМЕРАЦИЯ
 *
 *   number      сквозной номер урока в курсе, 1–85; он же в имени файла
 *   level       уровень: A0, A1, A2, B1, B2
 *   planLesson  номер урока внутри уровня, как в плане курса («A1, урок 3»)
 *
 * Пара level + planLesson общая для частей, part различает их. Это проверяется
 * при загрузке.
 *
 * Практический урок (lessons/practice-NN.json, kind: "practice") — отдельная
 * серия со своей нумерацией: number — сквозной номер практики (имя файла),
 * planLesson — номер практики внутри уровня, afterLesson — урок, после
 * которого она стоит. Новых слов и теории в ней нет. Правила —
 * docs/practice-writing.md.
 *
 * Тематические уроки (lessons/thematic-NN.json, kind: "thematic") — отдельная
 * серия: number = planLesson, без part и afterLesson. Правила —
 * docs/thematic-writing.md.
 *
 * ────────────────────────────────────────────────────────────────────────
 * ВЫДЕЛЕНИЕ НОВОГО
 *
 * В полях `es` и `ru` (и в `alternatives`) новое выделяется прямо в строке:
 * "Quiero **aprender** español." Звёздочки парные, вложенности нет.
 * Презентация подсветит выделенное цветом.
 *
 * ────────────────────────────────────────────────────────────────────────
 * ЗАМЕТКИ (`notes`)
 *
 * Текст, который проговаривается за кадром, — дословно или близко к тому.
 * На слайд не выводится, только в окно докладчика. Объяснение словами живёт
 * здесь, рядом со слайдом, а не на слайде.
 *
 * ────────────────────────────────────────────────────────────────────────
 * КОНВЕНЦИЯ ТРАНСКРИПЦИИ (поле `ipa`)
 *
 * Обязательна: в строках таблиц `table` на любом уровне (это новые слова)
 * и во всех фразах уроков уровня A0 (это уроки про произношение). В остальных
 * местах — по желанию: орфография почти фонетическая, а транскрипция длинных
 * предложений ученику мало что даёт.
 *
 * Международный фонетический алфавит, кастильская норма, запись фонемная
 * (широкая) — без аллофонов:
 *
 *   ˈ       перед ударным слогом
 *   θ       c перед e, i и z: ˈgɾaθjas
 *   j       ll и y: ˈkomo te ˈjamas
 *   x       j и g перед e, i
 *   ɾ / r   одиночное r / начальное r и rr
 *   b d g   смычные ВЕЗДЕ, в том числе между гласными: enkanˈtado, ˈbibes
 *   .       только там, где зияние: ˈdi.as
 *
 * Смычные — сознательное упрощение: между гласными они звучат как
 * аппроксиманты (enkanˈtaðo, ˈbiβes), но для курса с нуля это лишний уровень
 * точности. Запрет на β ð ɣ ʎ проверяет `npm run check:slides`, чтобы новые
 * уроки не сползали к более узкой записи.
 * ────────────────────────────────────────────────────────────────────────
 */

/** Версия формата. Растёт, когда меняется форма файла, а не содержание. */
export const SCHEMA_VERSION = 3

export const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'] as const
export type Level = (typeof LEVELS)[number]

export interface PhraseSource {
  es: string
  ru: string
  ipa?: string
}

export interface TableRowSource extends PhraseSource {
  /** Сочетание в словарной форме, которое открывается перед примером. */
  expression?: PhraseSource
}

export interface DialogueLineSource extends PhraseSource {
  /** Ключ из `speakers` урока. */
  speaker: string
}

export interface SlideSourceBase {
  /** Необязателен: если не задан, собирается из типа и номера слайда. */
  id?: string
  /** Текст за кадром — см. шапку файла. */
  notes?: string[]
}

/** Титул: курс, урок и тема берутся из метаданных. */
export interface TitleSlideSource extends SlideSourceBase {
  type: 'title'
  /**
   * Тема по строкам, когда автоматический перенос неудачный. Строки через
   * пробел дают ровно `title` урока. По умолчанию — `title` одной строкой.
   */
  topic?: string[]
  /** Дополнительные пункты под темой на титульном слайде. */
  agenda?: string[]
}

export interface SectionSlideSource extends SlideSourceBase {
  type: 'section'
  title: string
  hint?: string
}

/** Таблица новых слов и фраз. Не более 5 строк, `ipa` обязательна. */
export interface TableSlideSource extends SlideSourceBase {
  type: 'table'
  title: string
  /** Переопределение подписей колонок, можно частичное. */
  headers?: { es?: string; ru?: string }
  rows: TableRowSource[]
}

/**
 * Правило: формула конструкции и примеры.
 *
 *   "pattern": ["quiero", "+", "инфинитив"]
 *
 * "+" рисуется как знак, испанское слово — залитой плашкой, элемент на кириллице
 * («инфинитив») — пустой рамкой, местом для подстановки. Примеров не больше 3.
 */
export interface RuleSlideSource extends SlideSourceBase {
  type: 'rule'
  title: string
  pattern: string[]
  /** Одна-две строки пояснения под формулой. */
  text?: string
  examples: PhraseSource[]
}

export interface ConjugationRowSource {
  /** «yo», «él / ella / usted». */
  pronoun: string
  /** Основа и окончание: habl + o. У неправильной формы основа может быть пустой. */
  stem: string
  /** Выделяется цветом. */
  ending: string
  ru: string
  ipa?: string
}

/** Спряжение: до 6 строк, окончания подсвечены. */
export interface ConjugationSlideSource extends SlideSourceBase {
  type: 'conjugation'
  /** Инфинитив: hablar. */
  verb: string
  /** Перевод инфинитива: говорить. */
  ru: string
  rows: ConjugationRowSource[]
}

/** Форма глагола в сравнении спряжений: основа + окончание, без перевода. */
export interface VerbFormSource {
  stem: string
  ending: string
  ipa?: string
}

export interface ConjugationCompareRowSource {
  pronoun: string
  /** Формы по порядку `verbs`: forms[0] — первого глагола, forms[1] — второго. */
  forms: VerbFormSource[]
}

/**
 * Спряжение двух глаголов рядом: hablar и comer, comer и vivir. До 6 строк,
 * у каждой строки — местоимение и форма каждого глагола. Перевод — только
 * у инфинитивов в шапке колонок: лицо и так видно по местоимению.
 */
export interface ConjugationCompareSlideSource extends SlideSourceBase {
  type: 'conjugationCompare'
  title: string
  /** Ровно два глагола: { verb: "hablar", ru: "говорить" }. */
  verbs: { verb: string; ru: string }[]
  rows: ConjugationCompareRowSource[]
}

/** Пункт колонки сравнения. `ru` не обязателен: у неверного варианта перевода нет. */
export interface CompareItemSource {
  es: string
  ru?: string
  ipa?: string
}

export interface CompareSideSource {
  /** «ser — какой вообще», «по-русски», «так не говорят». */
  label: string
  /**
   * `wrong` — колонка неверных вариантов: ✗ и зачёркивание;
   * `right` — ✓. Без tone колонки равноправны (ser / estar).
   */
  tone?: 'wrong' | 'right'
  items: CompareItemSource[]
}

/**
 * Сравнение в две колонки: ser / estar, perfecto / indefinido,
 * «по-русски / по-испански», неверно / верно. Пункты идут парами по строкам:
 * items[0] слева стоит напротив items[0] справа. Не более 3 строк.
 */
export interface CompareSlideSource extends SlideSourceBase {
  type: 'compare'
  title: string
  left: CompareSideSource
  right: CompareSideSource
}

export interface PracticePhraseSource extends PhraseSource {
  /** Уточнение к заданию, когда перевод неоднозначен: «вежливо», «девушке». */
  hint?: string
  /** Другие правильные ответы: «Yo hablo español» при es «Hablo español». Не больше 2. */
  alternatives?: string[]
}

export interface PracticeSlideSource extends SlideSourceBase {
  type: 'practice'
  /** Имя группы из `practiceGroups` урока. */
  group: string
  phrase: PracticePhraseSource
  /** Пауза именно этого задания, мс — главнее паузы группы. */
  pauseMs?: number
}

export interface DialogueSlideSource extends SlideSourceBase {
  type: 'dialogue'
  title: string
  lines: DialogueLineSource[]
}

/**
 * Связный текст: рассказ о себе, мини-история. Предложения идут одним абзацем,
 * перевод — абзацем под ним; открываются по одному предложению на шаг.
 * Не больше 10 предложений, 360 знаков испанского и 420 перевода: длинный
 * текст режьте на слайды с одинаковым `title` — появится «1/2».
 */
export interface TextSlideSource extends SlideSourceBase {
  type: 'text'
  title: string
  sentences: PhraseSource[]
}

export interface FinalSlideSource extends SlideSourceBase {
  type: 'final'
  title: string
  bullets: string[]
  nextTitle: string
  nextText: string
  outro?: string
}

export type SlideSource =
  | TitleSlideSource
  | SectionSlideSource
  | TableSlideSource
  | RuleSlideSource
  | ConjugationSlideSource
  | ConjugationCompareSlideSource
  | CompareSlideSource
  | PracticeSlideSource
  | DialogueSlideSource
  | TextSlideSource
  | FinalSlideSource

export interface PracticeGroupSource {
  name: string
  /**
   * Пауза перед ответом, мс. Если не задана — считается для каждого задания
   * по длине испанской фразы (derive.ts), и короткое «Trabajo mucho» не ждёт
   * столько же, сколько длинная фраза.
   */
  pauseMs?: number
}

export const PARTS_OF_SPEECH = [
  'noun',
  'verb',
  'adj',
  'adv',
  'pron',
  'prep',
  'conj',
  'art',
  'num',
  'interj',
  'phrase',
] as const

export interface VocabularyEntrySource {
  /** Словарная форма: инфинитив, существительное с артиклем — «el año». */
  es: string
  ru: string
  pos: (typeof PARTS_OF_SPEECH)[number]
  /**
   * Транскрипция словарной формы — для PDF-конспекта. Нужна, только если слово
   * не встречается в фразах урока с `ipa` отдельным словом (инфинитив, который
   * на слайдах только в спряжённой форме).
   */
  ipa?: string
}

/** Сторона «типичной ошибки» в выжимке: одна фраза и подпись колонки. */
export interface SummaryMistakeSideSource {
  /** По умолчанию «так не говорят» / «так говорят». */
  label?: string
  es: string
  ru?: string
}

/**
 * Краткий конспект (выжимка) — одна страница A4 для Telegram. Содержимое
 * пишется явно, а не выбирается из слайдов: выжимка — отдельный текст.
 */
export interface SummarySource {
  /** Ключевые фразы, 6–10. `ipa` необязательна: выводится флагом `--ipa`. */
  phrases: PhraseSource[]
  /** Главное правило урока, 2–3 строки. `**…**` выделяет. */
  rule: string
  /** Одна типичная ошибка: ✗ слева, ✓ справа. */
  mistake: { wrong: SummaryMistakeSideSource; right: SummaryMistakeSideSource }
  /** Мини-практика, 3–5 заданий; ответы печатаются на той же странице. */
  practice: PracticePhraseSource[]
}

/** Ячейка сводной таблицы: «**el** libro — книга». */
export interface HandoutCellSource {
  es: string
  ru?: string
}

/**
 * Сводная таблица только для полного конспекта, на слайды не выводится:
 * подписи строк слева, по ячейке на каждую колонку.
 */
export interface HandoutTableSource {
  title: string
  columns: string[]
  rows: { label: string; cells: HandoutCellSource[] }[]
}

/**
 * Слайды практического урока: без теории (rule, conjugation, compare) —
 * задания и связная речь из уже знакомого. table — только памятка форм перед
 * заданиями, без новых слов (docs/practice-writing.md, раздел 3).
 */
export const PRACTICE_SLIDE_TYPES = ['title', 'section', 'table', 'practice', 'text', 'dialogue', 'final'] as const

export interface LessonSource {
  schemaVersion: number
  /**
   * Сквозной номер урока курса, практики или тематического урока;
   * он же в имени файла (lesson-NN.json / practice-NN.json / thematic-NN.json).
   */
  number: number
  /** Номер части обычного урока, если она вынесена в lesson-NN.P.json. */
  part?: number
  /** Нет поля — обычный урок курса. Остальные серии имеют свой префикс файла. */
  kind?: 'practice' | 'thematic'
  /** Только у практики: сквозной номер урока, после которого она стоит. */
  afterLesson?: number
  level: Level
  /** Номер урока или практики внутри уровня; в тематической серии равен number. */
  planLesson: number
  title: string
  /** Название курса — на титульный слайд. */
  course: string
  /**
   * Слова, которые урок вводит. На слайды не выводятся; у обычных уроков
   * из них `npm run vocab:build` собирает docs/vocabulary.md.
   */
  newVocabulary?: VocabularyEntrySource[]
  /** Конструкции, которые урок вводит впервые: «quiero / puedo / necesito + инфинитив». */
  newGrammar?: string[]
  /** Ключ → имя персонажа. Цвет назначает рендерер. */
  speakers: Record<string, string>
  /** Подписи колонок таблиц по умолчанию. */
  tableHeaders: { es: string; ru: string }
  practiceGroups: PracticeGroupSource[]
  slides: SlideSource[]
  /** Краткий конспект. Нет блока — выжимка для урока не собирается. */
  summary?: SummarySource
  /** Сводные таблицы полного конспекта — после теории, перед практикой. */
  handoutTables?: HandoutTableSource[]
  /** Дополнительные задания с ответами только для полного конспекта. */
  handoutPractice?: { name: string; tasks: PracticePhraseSource[] }[]
}
