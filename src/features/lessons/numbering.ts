type LessonNumber = { number: number; part?: number }

export function numberWithPart(number: number | string, part?: number): string {
  return part === undefined ? String(number) : `${number}.${part}`
}

export function compareLessonNumbers(a: LessonNumber, b: LessonNumber): number {
  return a.number - b.number || (a.part ?? 0) - (b.part ?? 0)
}

export function parseLessonNumber(value: string): LessonNumber | undefined {
  const match = /^(\d+)(?:\.([1-9]\d*))?$/.exec(value)
  if (!match) return
  const number = Number(match[1])
  const part = match[2] === undefined ? undefined : Number(match[2])
  if (!Number.isSafeInteger(number) || number < 1) return
  if (part !== undefined && !Number.isSafeInteger(part)) return
  return { number, part }
}

/** Номер без части открывает обычный урок или первую часть. */
export function matchesLessonNumber(lesson: LessonNumber, reference: LessonNumber): boolean {
  return lesson.number === reference.number && (
    reference.part === undefined ? (lesson.part ?? 1) === 1 : lesson.part === reference.part
  )
}
