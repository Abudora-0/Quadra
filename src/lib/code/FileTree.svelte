<script lang="ts">
  import type { TreeNode } from '../api'
  import { openFile, project, projectName, refresh } from '../project.svelte'
  import LanguageIcon from '../ui/LanguageIcon.svelte'
  import { languageFor } from '../theme/themes'
  import Icon from '../ui/Icon.svelte'
  import { showMenu, type MenuItem } from '../ui/contextMenu.svelte'
  import { chooseFolder, newEntry, parentOf, remove, rename } from './actions'
  import { openFinder } from './finder.svelte'

  let closed = $state<Record<string, boolean>>({})

  const folderItems = (folder: string): MenuItem[] => [
    { label: 'New file', hint: folder ? '' : 'Ctrl+N', run: () => newEntry(folder, false) },
    { label: 'New folder', run: () => newEntry(folder, true) },
  ]

  function nodeMenu(e: MouseEvent, node: TreeNode) {
    showMenu(e, [
      ...(node.dir ? folderItems(node.path) : [{ label: 'Open', run: () => openFile(node.path) }]),
      { label: 'Rename', hint: 'F2', run: () => rename(node.path) },
      { label: 'Delete', hint: 'Del', run: () => remove(node.path, node.dir) },
    ])
  }

  function background(e: MouseEvent) {
    showMenu(e, [
      ...folderItems(''),
      { label: 'Open folder', hint: 'Ctrl+O', run: chooseFolder },
      { label: 'Refresh', run: refresh },
    ])
  }

  function keys(e: KeyboardEvent, node: TreeNode) {
    if (e.key === 'F2') rename(node.path)
    else if (e.key === 'Delete') remove(node.path, node.dir)
    else return
    e.preventDefault()
  }

  const newInCurrentFolder = () => newEntry(project.active ? parentOf(project.active) : '', false)
</script>

<div class="head">
  <div>
    <div class="label">Project</div>
    <div class="name" title={project.root}>{projectName()}</div>
  </div>
  <button aria-label="Search in files" title="Search in files (Ctrl+Shift+F)" onclick={() => openFinder('search')}>
    <Icon name="search" size={18} />
  </button>
  <button aria-label="New file" title="New file (Ctrl+N)" onclick={newInCurrentFolder}>
    <Icon name="newFile" size={18} />
  </button>
  <button aria-label="Open folder" title="Open folder (Ctrl+O)" onclick={chooseFolder}>
    <Icon name="folder" size={18} />
  </button>
</div>

{#snippet rows(nodes: TreeNode[], depth: number)}
  {#each nodes as node (node.path)}
    <button
      class="row"
      class:active={node.path === project.active}
      class:folder={node.dir}
      style:padding-left="{8 + depth * 14}px"
      title={node.path}
      aria-expanded={node.dir ? !closed[node.path] : undefined}
      onclick={() => (node.dir ? (closed[node.path] = !closed[node.path]) : openFile(node.path))}
      oncontextmenu={(e) => nodeMenu(e, node)}
      onkeydown={(e) => keys(e, node)}
    >
      {#if node.dir}
        <span class="chevron" class:open={!closed[node.path]}><Icon name="chevron" size={12} /></span>
      {:else if languageFor(node.path) && !/\.css$/i.test(node.path)}
        <LanguageIcon name={languageFor(node.path)!.name} size={13} />
      {:else}
        <span class="dot"></span>
      {/if}
      <span class="text">{node.name}</span>
    </button>
    {#if node.dir && !closed[node.path]}
      {@render rows(node.children, depth + 1)}
    {/if}
  {/each}
{/snippet}

<div class="tree" role="group" aria-label="Files" oncontextmenu={background}>
  {@render rows(project.tree, 0)}
  {#if project.root && !project.tree.length}
    <p>This folder is empty.</p>
  {/if}
</div>

<style>
  .head {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    padding: 0 0 10px;
  }
  .head > div {
    flex: 1;
    min-width: 0;
    padding: 0 8px;
  }
  .name {
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .head button {
    width: 28px;
    height: 28px;
    flex: none;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
  }
  .head button:hover {
    background: var(--raised);
    color: var(--text);
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .row {
    width: 100%;
    height: 30px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    text-align: left;
  }
  .row:hover {
    background: var(--panel);
    color: var(--text);
  }
  .row.active {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
  }
  .row:focus-visible {
    outline-offset: -2px;
  }
  .dot {
    width: 7px;
    height: 7px;
    flex: none;
    margin: 0 3px;
    border-radius: 50%;
    background: var(--muted);
  }
  .chevron {
    width: 13px;
    flex: none;
    display: grid;
    place-items: center;
    transition: transform 0.1s;
  }
  .chevron.open {
    transform: rotate(90deg);
  }
  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  p {
    padding: 0 8px;
    font-size: 13px;
    color: var(--muted);
  }
</style>
