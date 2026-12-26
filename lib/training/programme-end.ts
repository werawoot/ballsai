import { bandForAge, canSelfStart, programsForBand, type Program } from './content'
import { addDays, type Progress } from './schedule'
import type { TrainingTodayView } from './today'

// The end of a programme (owner, 25 Dec 2026). Its days run by the calendar (lib/training/schedule.ts),
// so it ends for everyone: for the person who recorded every session, and for the one who came back
// after its last week. Free of React and the database.

/** `completed`: every planned session is recorded. `over`: none is left to do, and some were missed. */
export type ProgrammeEnd = 'completed' | 'over'

/** Null while the programme runs, including its last week while a missed session can still be made up. */
export function programmeEnd(progress: Progress): ProgrammeEnd | null {
  if (progress.done >= progress.total) return 'completed'
  const count = (key: 'planned' | 'done') => progress.thisWeek.filter(day => day[key]).length
  return progress.next === null && count('done') >= count('planned') ? 'over' : null
}

export type EndedProgramme = { enrollmentId: string; program: Program; end: ProgrammeEnd; done: number; total: number }

/** The programmes still marked active whose sessions are over, the latest started first. Starting any
 * programme marks them finished (ScheduleForm), so they stop counting against the three at a time (sql/63). */
export function endedProgrammes(view: TrainingTodayView): EndedProgramme[] {
  return view.programs.flatMap(({ enrollment, program, progress }) => {
    const end = programmeEnd(progress)
    return end ? [{ enrollmentId: enrollment.id, program, end, done: progress.done, total: progress.total }] : []
  })
}

/** The first day of a new round: today, or tomorrow for someone who trained today in a programme that has
 * ended or no longer runs, and would otherwise be asked for a second session the same day. `trainedToday`:
 * every enrolment trained today (fetchTrainedOn); `view` holds only those still marked active. */
export function newRoundStart(view: TrainingTodayView, today: string, trainedToday: string[] = []): string {
  const stopped = trainedToday.some(id => !view.programs.some(item => item.enrollment.id === id))
  return stopped || view.programs.some(item => item.progress.doneToday && programmeEnd(item.progress)) ? addDays(today, 1) : today
}

/** What to train after `program`: another one this person may start alone, of their own age where it is known. */
export function programmeAfter(program: Program, age: number | null | undefined): Program | null {
  return programsForBand(bandForAge(age) ?? program.band)
    .find(item => item.id !== program.id && canSelfStart(item, age)) ?? null
}
