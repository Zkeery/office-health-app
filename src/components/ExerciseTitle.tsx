import type { getExercise } from '../data/exercises'

type Exercise = NonNullable<ReturnType<typeof getExercise>>

export function ExerciseTitle({ exercise }: { exercise: Exercise }) {
  const suffix = ` ${exercise.durationMin} 分钟`
  return exercise.name.endsWith(suffix) ? exercise.name.slice(0, -suffix.length) : exercise.name
}
