import type { Lesson } from '../slides/types'
import { deriveLesson } from './derive'
import { compareLessonNumbers, numberWithPart } from './numbering'
import { parseLesson } from './parse'

/**
 * Уроки лежат в lessons/lesson-NN.json и lessons/lesson-NN.P.json,
 * практические — в lessons/practice-NN.json, тематические — в lessons/thematic-NN.json.
 * Новый урок = новый файл по этому шаблону, больше ничего трогать не нужно:
 * Vite подхватывает его при сборке сам, номер берётся из имени файла.
 */
const files = import.meta.glob<unknown>(
  ['../../../lessons/lesson-*.json', '../../../lessons/practice-*.json', '../../../lessons/thematic-*.json'],
  { eager: true, import: 'default' },
)

/** Место в курсе: практика стоит сразу после своего урока. */
const position = (lesson: Lesson): number =>
  lesson.kind === 'practice' ? (lesson.afterLesson ?? 0) + 0.5 : lesson.number

function load(): [Lesson, ...Lesson[]] {
  const parsed = Object.entries(files).map(([path, raw]) => {
    const name = path.slice(path.lastIndexOf('/') + 1)
    return deriveLesson(parseLesson(name, raw))
  })

  // Номер в плане курса с учётом части — второй адрес урока.
  const byPlan = new Map<string, string>()
  for (const lesson of parsed) {
    const planNumber = numberWithPart(lesson.planLesson, lesson.part)
    const key = lesson.kind === 'thematic' ? lesson.id : `${lesson.kind}-${lesson.level}-${planNumber}`
    const other = byPlan.get(key)
    if (other !== undefined) {
      throw new Error(
        `${other} и ${lesson.id}: повторяется номер ${planNumber} в серии ${lesson.kind}`,
      )
    }
    byPlan.set(key, lesson.id)
  }

  const [first, ...rest] = parsed.sort((a, b) =>
    Number(a.kind === 'thematic') - Number(b.kind === 'thematic')
    || position(a) - position(b) || compareLessonNumbers(a, b))
  if (!first) throw new Error('в папке lessons/ нет файлов lesson-NN.json')
  return [first, ...rest]
}

export const lessonList = load()

export const lessons: Record<string, Lesson> = Object.fromEntries(
  lessonList.flatMap((lesson) => lesson.part === 1
    ? [[lesson.id, lesson], [String(lesson.number), lesson]]
    : [[lesson.id, lesson]]),
)

export function getLesson(id: string): Lesson {
  return (Object.hasOwn(lessons, id) ? lessons[id] : undefined) ?? lessonList[0]
}
