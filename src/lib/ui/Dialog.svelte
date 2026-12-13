<script lang="ts">
  import { dialog } from './prompts.svelte'

  let element = $state<HTMLDialogElement>()
  let input = $state<HTMLInputElement>()
  let value = $state('')
  let error = $state('')

  const question = $derived(dialog.question)

  $effect(() => {
    if (!element) return
    if (!question) {
      element.close()
      return
    }
    value = question.value ?? ''
    error = ''
    if (!element.open) element.showModal()
    queueMicrotask(() => {
      input?.focus()
      // Select the name but not the extension, like Explorer
      const dot = input?.value.lastIndexOf('.') ?? -1
      input?.setSelectionRange(0, dot > 0 ? dot : (input?.value.length ?? 0))
    })
  })

  async function accept(e: SubmitEvent) {
    e.preventDefault()
    const failed = await question?.submit?.(value.trim()).catch(String)
    if (failed) error = failed
    else dialog.answer(true)
  }
</script>

<dialog bind:this={element} onclose={() => dialog.question && dialog.answer(false)}>
  {#if question}
    <form onsubmit={accept}>
      <h2>{question.title}</h2>
      {#if question.text}<p>{question.text}</p>{/if}
      {#if question.value !== undefined}
        <input bind:this={input} bind:value aria-label={question.title} spellcheck="false" autocomplete="off" />
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="buttons">
        <button type="button" class="btn" onclick={() => dialog.answer(false)}>Cancel</button>
        <button type="submit" class="btn primary" class:danger={question.danger}>{question.confirm}</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  dialog {
    width: 380px;
    padding: 20px;
    border-radius: 14px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 16px 48px #0008;
  }
  dialog::backdrop {
    background: #0007;
  }
  h2 {
    margin: 0 0 12px;
    font-size: 17px;
  }
  p {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 20px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  input {
    width: 100%;
    height: 34px;
    margin-bottom: 12px;
    padding: 0 10px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    font-size: 13px;
  }
  .error {
    color: var(--danger);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }
  .btn.danger {
    border-color: var(--danger);
    background: var(--danger);
  }
</style>
