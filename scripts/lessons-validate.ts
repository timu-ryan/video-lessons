/**
 * Проверка всех lessons/*.json: `npm run lessons:validate`.
 *
 * Урок загружается ровно так же, как в приложении (parse.ts → derive.ts),
 * поэтому ошибка здесь = урок не откроется. Сверх этого проверяется
 * нумерация, которую приложение не знает:
 *
 *   - number попадает в диапазон своего уровня (A0 — 1–14, A1 — 15–40,
 *     A2 — 41–65, B1 — 66–85);
 *   - planLesson = number − начало уровня + 1;
 *   - номер в плане уникален, части идут подряд с 1.
 *
 * Практические уроки lessons/practice-NN.json:
 *
 *   - number идут подряд с 1, afterLesson — по порядку курса;
 *   - afterLesson — урок того же уровня, и его файл есть;
 *   - planLesson — номер практики внутри уровня по порядку.
 *
 * Номер в имени файла сверяет сам parse.ts. Заодно проверяются допматериалы
 * extras/*.json (scripts/extras.ts): у каждого есть урок, формат и лимиты
 * соблюдены. Код выхода 1, если есть ошибки.
 */
import { deriveLesson } from '../src/features/lessons/derive.ts'
import { loadExtras } from './extras.ts'
import { LEVEL_RANGES, loadLessons, loadPractices, loadThematicLessons } from './lessons.ts'

const { lessons, errors } = loadLessons(deriveLesson)

const byPlan = new Map<string, number>()
for (const { file, lesson } of lessons) {
  const range = LEVEL_RANGES[lesson.level]
  if (!range) {
    errors.push(`${file}: для уровня ${lesson.level} в плане курса нет уроков`)
  } else if (lesson.number < range.first || lesson.number > range.last) {
    errors.push(
      `${file}: number = ${lesson.number}, а уроки ${lesson.level} — ${range.first}–${range.last}`,
    )
  } else {
    const planLesson = lesson.number - range.first + 1
    if (lesson.planLesson !== planLesson) {
      errors.push(
        `${file}: planLesson = ${lesson.planLesson}, а урок ${lesson.number} — это ${lesson.level}, урок ${planLesson}`,
      )
    }
  }

  const key = `${lesson.level}-${lesson.planLesson}`
  const previous = byPlan.get(key)
  if (lesson.part === undefined ? previous !== undefined : lesson.part !== (previous ?? 0) + 1 || previous === 0) {
    errors.push(`${file}: ${key} должен быть одним уроком или частями, пронумерованными подряд с 1`)
  }
  byPlan.set(key, lesson.part ?? 0)
}

const { lessons: practices, errors: practiceErrors } = loadPractices(deriveLesson)
errors.push(...practiceErrors)

const lessonNumbers = new Set(lessons.map(({ lesson }) => lesson.number))
const practicesInLevel = new Map<string, number>()
let previousAfter = 0
for (const [index, { file, lesson: practice }] of practices.entries()) {
  const after = practice.afterLesson ?? 0
  const range = LEVEL_RANGES[practice.level]
  if (practice.number !== index + 1) {
    errors.push(`${file}: практики нумеруются подряд с 1, а перед ней их ${index}`)
  }
  if (!range || after < range.first || after > range.last) {
    errors.push(`${file}: afterLesson = ${after} — это не урок уровня ${practice.level}`)
  } else if (!lessonNumbers.has(after)) {
    errors.push(`${file}: afterLesson = ${after}, а файла урока ${after} нет — словарь не проверить`)
  }
  if (after < previousAfter) {
    errors.push(`${file}: стоит после урока ${after}, а предыдущая практика — после ${previousAfter}`)
  }
  previousAfter = after

  const planLesson = (practicesInLevel.get(practice.level) ?? 0) + 1
  practicesInLevel.set(practice.level, planLesson)
  if (practice.planLesson !== planLesson) {
    errors.push(
      `${file}: planLesson = ${practice.planLesson}, а это практика ${planLesson} уровня ${practice.level}`,
    )
  }
}

const { lessons: thematic, errors: thematicErrors } = loadThematicLessons(deriveLesson)
errors.push(...thematicErrors)
const thematicNumbers = new Set<number>()
for (const { file, lesson } of thematic) {
  if (thematicNumbers.has(lesson.number)) {
    errors.push(`${file}: тематический урок с номером ${lesson.number} уже есть`)
  }
  thematicNumbers.add(lesson.number)
}

const { extras, errors: extraErrors } = loadExtras(lessons.map(({ lesson }) => lesson))
const thematicExtras = loadExtras(thematic.map(({ lesson }) => lesson), 'thematic')
errors.push(...extraErrors, ...thematicExtras.errors)

if (errors.length > 0) {
  for (const error of errors) console.error(`✗ ${error}`)
  console.error(`\nОшибок: ${errors.length}`)
  process.exit(1)
}
console.log(
  `✓ Уроков: ${lessons.length}, практик: ${practices.length}, тематических: ${thematic.length}, доп. материалов: ${extras.length + thematicExtras.extras.length}, ошибок нет`,
)
