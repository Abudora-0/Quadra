<script lang="ts">
  import Icon from './Icon.svelte'

  let { icon, title, text }: { icon: string; title: string; text: string } = $props()
</script>

<div class="empty">
  <span class="badge"><Icon name={icon} size={26} /></span>
  <h2>{title}</h2>
  <p>{text}</p>
</div>

<style>
  .empty {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 24px;
  }
  .badge {
    width: 56px;
    height: 56px;
    border-radius: 18px;
    display: grid;
    place-items: center;
    background: var(--raised);
    border: 1px solid var(--border);
    color: var(--accent);
  }
  h2 {
    margin: 18px 0 6px;
    font-size: 18px;
    font-weight: 600;
  }
  p {
    margin: 0;
    max-width: 340px;
    font-size: 13px;
    line-height: 20px;
    color: var(--muted);
  }
</style>
