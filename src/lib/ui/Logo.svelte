<script lang="ts">
  let { size = 26, first = '#C8F25A' }: { size?: number; first?: string } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
  <rect x="1" y="1" width="12" height="12" rx="4" fill={first} />
  <circle cx="21" cy="7" r="6" fill="#7CC4FF" />
  <circle cx="7" cy="21" r="6" fill="#9FE3D6" />
  <rect x="15" y="15" width="12" height="12" rx="4" fill="#E4EEE9" />
</svg>
