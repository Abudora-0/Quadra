/** A themed replacement for the browser's prompt() and confirm(). */
export interface Question {
  title: string
  text?: string
  /** Show a text box, starting with this value */
  value?: string
  confirm: string
  danger?: boolean
  /** Return a message to keep the dialog open */
  submit?: (value: string) => Promise<string | void>
}

export const dialog = $state({
  question: null as Question | null,
  answer: (_accepted: boolean) => {},
})

export function ask(question: Question): Promise<boolean> {
  dialog.answer(false)
  dialog.question = question
  return new Promise((resolve) => {
    dialog.answer = (accepted) => {
      dialog.question = null
      dialog.answer = () => {}
      resolve(accepted)
    }
  })
}
