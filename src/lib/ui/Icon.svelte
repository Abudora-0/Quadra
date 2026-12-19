<script lang="ts">
  const paths: Record<string, string> = {
    code: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
    database:
      'M19 6c0 1.7-3.1 3-7 3S5 7.7 5 6s3.1-3 7-3 7 1.3 7 3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    diagram:
      'M4.5 4h4A1.5 1.5 0 0110 5.500v3A1.5 1.500 0 018.500 10h-4A1.5 1.500 0 013 8.500v-3A1.5 1.500 0 014.500 4zM15.500 14h4a1.500 1.500 0 011.500 1.500v3a1.500 1.500 0 01-1.500 1.500h-4a1.500 1.500 0 01-1.500-1.500v-3a1.500 1.500 0 011.500-1.500zM10 7h4a3 3 0 013 3v4',
    window: 'M5.500 4h13A2.500 2.500 0 0121 6.500v11a2.500 2.500 0 01-2.500 2.500h-13A2.500 2.500 0 013 17.500v-11A2.500 2.500 0 015.500 4zM3 9h18',
    branch: 'M6 8.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM6 20.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM18 10.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM6 8.500v7M18 10.500c0 3-3 4-6 4s-5.500.500-6 1',
    stepOver: 'M4 14a8 8 0 0114.500-4M19 4v6h-6M11 19a1 1 0 102 0 1 1 0 10-2 0',
    stepInto: 'M12 3v11M7 9.500l5 5 5-5M11 20a1 1 0 102 0 1 1 0 10-2 0',
    stepOut: 'M12 14V3M7 7.500l5-5 5 5M11 20a1 1 0 102 0 1 1 0 10-2 0',
    stop: 'M7 7h10v10H7z',
    bug: 'M8.500 10a3.500 3.500 0 017 0v5a3.500 3.500 0 01-7 0zM9.500 7.500a2.500 2.500 0 015 0M4 9l4.500 2M20 9l-4.500 2M3.500 14h5M20.500 14h-5M5 20l4-2.500M19 20l-4-2.500M12 11v7',
    box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9',
    search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4.200-4.200',
    practice: 'M4 6l2 2 3.500-3.500M4 14l2 2 3.500-3.500M13 7h7M13 15h7',
    sliders:
      'M4 8h10M18 8h2M4 16h2M10 16h10M18 8a2 2 0 11-4 0 2 2 0 014 0zM10 16a2 2 0 11-4 0 2 2 0 014 0z',
    check: 'M5 12.500l4.500 4.500L19 7.500',
    play: 'M7 5l12 7-12 7z',
    newFile: 'M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9l-6-6zv6h6M12 12v6M9 15h6',
    folder: 'M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
    chevron: 'M9 6l6 6-6 6',
    back: 'M15 5l-7 7 7 7',
    refresh: 'M20 12a8 8 0 11-2.6-5.9M20 4v5h-5',
    close: 'M6 6l12 12M18 6L6 18',
    undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
    redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
    grid: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
    align: 'M4 3v18M8 6h12v4H8zM8 14h7v4H8z',
    fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    file: 'M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9l-6-6v6h6',
  }

  let { name, size = 22, stroke = 1.7 }: { name: string; size?: number; stroke?: number } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={name === 'play' ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
