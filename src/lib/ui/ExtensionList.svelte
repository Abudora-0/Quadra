<script lang="ts">
  import type { Extension } from '../api'
  import { extensions, openExtensions, setExtension } from '../extensions.svelte'
  import Toggle from './Toggle.svelte'

  /** In words, what turning it on would add. Commands are shown in full. */
  function adds(item: Extension) {
    const snippets = Object.values(item.snippets).reduce((total, list) => total + list.length, 0)
    const count = (n: number, word: string) => (n ? `${n} ${word}${n > 1 ? 's' : ''}` : '')
    return [count(snippets, 'snippet'), count(item.templates.length, 'template'), count(item.languages.length, 'language colouring')]
      .filter(Boolean)
      .join(', ')
  }
  const commands = (item: Extension) =>
    item.runners.flatMap((runner) =>
      [runner.compile, runner.run]
        .filter((command) => command.length)
        .map((command) => `Runs .${runner.extensions.join(', .')}: ${command.join(' ')}`),
    )
</script>

<ul>
  {#each extensions.items as item (item.id)}
    <li aria-label={item.name}>
      <div class="what">
        <span class="name">{item.name}</span>
        <span class="about">{item.description}</span>
        {#if item.error}
          <span class="error" role="alert">{item.error}</span>
        {:else}
          <span class="about">{adds(item)}</span>
          {#each commands(item) as command}
            <code>{command}</code>
          {/each}
        {/if}
      </div>
      <Toggle label="Use {item.name}" on={item.enabled} disabled={!!item.error} onchange={(on) => setExtension(item.id, on)} />
    </li>
  {:else}
    <li class="none">None yet. Add the example to see how one is written.</li>
  {/each}
</ul>
<div class="buttons">
  <button class="btn" onclick={() => openExtensions(true)}>Add the example</button>
  <button class="btn" onclick={() => openExtensions(false)}>Open folder</button>
</div>
<p class="hint">An extension that runs programs does so with your rights. Turn on only ones you trust.</p>
{#if extensions.error}<p class="error" role="alert">{extensions.error}</p>{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 4px;
    border-top: 1px solid var(--border);
  }
  .what {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-weight: 600;
  }
  .about,
  .none,
  .hint {
    font-size: 12px;
    color: var(--muted);
  }
  code {
    font: 12px/18px var(--mono);
    color: var(--soft);
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    gap: 8px;
    padding: 10px 4px 0;
  }
  .buttons .btn {
    height: 30px;
    font-size: 12px;
  }
  .hint {
    margin: 8px 4px 0;
  }
  .error {
    font-size: 12px;
    color: var(--danger);
    user-select: text;
  }
</style>
