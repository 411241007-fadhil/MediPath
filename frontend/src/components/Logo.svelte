<script>
  // tone "dark": tile gradien azure untuk ground terang. tone "light": tile putih untuk panel gelap.
  let { size = 32, tone = 'dark' } = $props();
  const uid = `lg-${Math.random().toString(36).slice(2, 8)}`;
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 32 32"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  aria-hidden="true"
  class="shrink-0"
>
  <defs>
    <linearGradient id={uid} x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#3B82F0" />
      <stop offset="1" stop-color="#123A8F" />
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="10" fill={tone === 'light' ? '#FFFFFF' : `url(#${uid})`} />
  <path
    d="M7.5 22.5V11.5L16 19.5L24.5 11.5V22.5"
    stroke={tone === 'light' ? '#1558C9' : '#FFFFFF'}
    stroke-width="2.6"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <circle cx="16" cy="8" r="2.2" fill={tone === 'light' ? '#F79009' : '#FFC857'} />
</svg>
