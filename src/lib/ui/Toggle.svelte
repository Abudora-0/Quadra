<script lang="ts">
  let {
    on,
    label,
    disabled = false,
    onchange,
  }: { on: boolean; label: string; disabled?: boolean; onchange: (on: boolean) => void } = $props()
</script>

<button role="switch" aria-checked={on} aria-label={label} {disabled} onclick={() => onchange(!on)}>
  <span></span>
</button>

<style>
  button {
    width: 38px;
    height: 22px;
    flex: none;
    padding: 0 2px;
    border-radius: 11px;
    border: 1px solid var(--border-strong);
    background: var(--raised);
    display: flex;
    align-items: center;
    transition: background-color 0.12s;
  }
  span {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--muted);
    transition: transform 0.12s;
  }
  button[aria-checked='true'] {
    border-color: var(--accent);
    background: var(--accent);
  }
  button[aria-checked='true'] span {
    transform: translateX(16px);
    background: var(--bg);
  }
  /* In Windows high contrast the knob is only a background, so keep it drawn */
  @media (forced-colors: active) {
    button {
      forced-color-adjust: none;
      border-color: ButtonText;
      background: ButtonFace;
    }
    span {
      background: ButtonText;
    }
    button[aria-checked='true'] {
      border-color: Highlight;
      background: Highlight;
    }
    button[aria-checked='true'] span {
      background: HighlightText;
    }
  }
</style>
