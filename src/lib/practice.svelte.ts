/** Practice mode: which exercise is open, and how the last check went. */
import { api } from './api'
import { exerciseFor, LANGS, same, type Exercise, type Lang } from './exercises/exercises'
import { createEntry, findNode, flushAll, openFile, project, refresh as reloadFiles } from './project.svelte'
import { saveSettings, settings } from './settings.svelte'

export interface Result {
  input: string
  expected: string
  got: string
  passed: boolean
  /** What went wrong besides the wrong answer, such as an error message */
  problem: string
}

export const practice = $state({
  id: '',
  lang: 'py' as Lang,
  results: [] as Result[],
  checking: false,
  checked: false,
  error: '',
})

export const solved = (id: string) => !!settings.practice?.[id]
export const solvedCount = () => Object.keys(settings.practice ?? {}).length

const extension = (lang: Lang) => (lang === 'py' ? 'py' : 'js')
export const pathFor = (exercise: Exercise, lang: Lang) => `practice/${exercise.id}.${extension(lang)}`

export const current = () => exerciseFor(practice.id)

/** Open an exercise, making its file from the starter the first time. */
export async function openExercise(id: string, lang = practice.lang) {
  const exercise = exerciseFor(id)
  if (!exercise || !project.root) return
  Object.assign(practice, { id, lang, results: [], checked: false, error: '' })
  const path = pathFor(exercise, lang)
  try {
    if (!findNode(path)) {
      if (!findNode('practice')) await createEntry('practice', true)
      await createEntry(path, false, exercise.starters[lang])
    } else await openFile(path)
  } catch (error) {
    practice.error = String(error)
  }
}

export const chooseLanguage = (lang: Lang) => openExercise(practice.id, lang)

export async function resetStarter() {
  const exercise = current()
  if (!exercise) return
  const path = pathFor(exercise, practice.lang)
  try {
    await flushAll()
    await api.writeFile(project.root, path, { text: exercise.starters[practice.lang], bom: false, crlf: false })
    // The editor shows the new text once the file is read again
    await reloadFiles()
    await openFile(path)
    Object.assign(practice, { results: [], checked: false })
  } catch (error) {
    practice.error = String(error)
  }
}

export const packFor = (lang: Lang) => LANGS.find((one) => one.id === lang)!.pack

/** Run the program on each test, in turn */
export async function check() {
  const exercise = current()
  if (!exercise || practice.checking) return
  const path = pathFor(exercise, practice.lang)
  practice.checking = true
  Object.assign(practice, { results: [], checked: false, error: '' })
  try {
    if (!(await flushAll())) return
    const results: Result[] = []
    for (const one of exercise.tests) {
      const ran = await api.checkRun(project.root, path, one.input)
      const problem = ran.timed_out
        ? 'It ran for too long. Is there a loop that never ends?'
        : ran.code !== 0
          ? ran.stderr.trim().split('\n').slice(-4).join('\n') || `The program stopped with code ${ran.code}.`
          : ''
      results.push({
        input: one.input.trimEnd(),
        expected: one.expected,
        got: ran.stdout.trimEnd(),
        passed: !problem && same(ran.stdout, one.expected),
        problem,
      })
      practice.results = [...results]
      // A program that does not even start fails the same way each time
      if (problem && !ran.timed_out) break
    }
    practice.checked = true
    if (results.length === exercise.tests.length && results.every((result) => result.passed) && !solved(exercise.id)) {
      settings.practice = { ...settings.practice, [exercise.id]: Date.now() }
      saveSettings()
    }
  } catch (error) {
    practice.error = String(error)
  } finally {
    practice.checking = false
  }
}
