<script lang="ts">
  import { connectServer, login } from '../data.svelte'
  import { settings } from '../settings.svelte'
  import Toggle from '../ui/Toggle.svelte'

  let element = $state<HTMLDialogElement>()
  let server = $state('')
  let windows = $state(true)
  let user = $state('')
  let password = $state('')
  /** Null until the user decides, then it follows the server's name */
  let trustChoice = $state<boolean | null>(null)
  let busy = $state(false)
  let error = $state('')

  // A server on this PC has a certificate it made for itself. A remote one is checked.
  const local = $derived(/^\s*(\.|\(local\)|\(localdb\)|localhost|127\.0\.0\.1)\s*([\\,]|$)/i.test(server))
  const trust = $derived(trustChoice ?? local)

  $effect(() => {
    if (!element) return
    if (!login.open) {
      element.close()
      return
    }
    if (element.open) return
    const saved = settings.mssql
    server = saved?.server ?? ''
    windows = saved?.windows ?? true
    user = saved?.user ?? ''
    trustChoice = saved?.trust ?? null
    password = error = ''
    element.showModal()
  })

  async function connect(e: SubmitEvent) {
    e.preventDefault()
    if (busy) return
    busy = true
    error = ''
    try {
      await connectServer({ server: server.trim(), windows, user, password, trust })
      login.open = false
      password = ''
    } catch (failed) {
      error = String(failed)
    }
    busy = false
  }
</script>

<dialog bind:this={element} onclose={() => (login.open = false)} aria-labelledby="connect-title">
  <form onsubmit={connect}>
    <h2 id="connect-title">Connect to SQL Server</h2>
    <p>A server you already have. Quadra installs nothing.</p>

    <label>
      <span>Server</span>
      <input bind:value={server} placeholder=".\SQLEXPRESS or host,1433" spellcheck="false" autocomplete="off" />
    </label>

    <div class="field">
      <span id="sign-in">Sign in with</span>
      <div class="segments" role="group" aria-labelledby="sign-in">
        <button type="button" aria-pressed={windows} onclick={() => (windows = true)}>Windows account</button>
        <button type="button" aria-pressed={!windows} onclick={() => (windows = false)}>SQL Server login</button>
      </div>
    </div>

    {#if !windows}
      <label>
        <span>User</span>
        <input bind:value={user} spellcheck="false" autocomplete="off" />
      </label>
      <label>
        <span>Password</span>
        <input type="password" bind:value={password} autocomplete="off" />
      </label>
      <p class="note">The password is not saved. Quadra asks again after a restart.</p>
    {/if}

    <div class="trust">
      <div>
        <strong>Trust the server's certificate</strong>
        <span>Needed for most servers on your own PC</span>
      </div>
      <Toggle label="Trust the server's certificate" on={trust} onchange={(on) => (trustChoice = on)} />
    </div>

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="buttons">
      <button type="button" class="btn" onclick={() => (login.open = false)}>Cancel</button>
      <button type="submit" class="btn primary" disabled={busy || !server.trim()}>
        {busy ? 'Connecting...' : 'Connect'}
      </button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: 420px;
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
    margin: 0;
    font-size: 17px;
  }
  p {
    margin: 4px 0 14px;
    font-size: 13px;
    line-height: 20px;
    color: var(--muted);
  }
  label,
  .field {
    display: block;
    margin-bottom: 12px;
  }
  label span,
  .field > span {
    display: block;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--soft);
  }
  input {
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    font-size: 13px;
  }
  /* Edge's own eye button does not follow the theme */
  input::-ms-reveal {
    display: none;
  }
  .segments {
    display: flex;
    gap: 4px;
    padding: 3px;
    border-radius: 11px;
    border: 1px solid var(--border);
    background: var(--bg);
  }
  .segments button {
    flex: 1;
    height: 28px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 13px;
    color: var(--muted);
  }
  .segments button[aria-pressed='true'] {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
  }
  .note {
    margin: -6px 0 12px;
    font-size: 12px;
  }
  .trust {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--border);
  }
  .trust strong {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }
  .trust span {
    font-size: 12px;
    color: var(--muted);
  }
  .error {
    margin: 4px 0 8px;
    max-height: 100px;
    overflow: auto;
    color: var(--danger);
    user-select: text;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
  }
</style>
