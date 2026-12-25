// The ground at dusk, drawn as one picture behind the 3D players.
const LAMPS = [0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4].map((col) => [col * 23 - 46, row * 21 - 8]));

export function Stadium() {
  return (
    <svg className="stadium" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#0a3a4a" /><stop offset="1" stopColor="#e58a4e" /></linearGradient>
        <linearGradient id="grass" x2="0" y2="1"><stop stopColor="#2f8a4d" /><stop offset="1" stopColor="#1c6338" /></linearGradient>
        <radialGradient id="glow"><stop stopColor="#fff6da" stopOpacity=".75" /><stop offset="1" stopColor="#fff6da" stopOpacity="0" /></radialGradient>
        <pattern id="crowd" width="22" height="16" patternUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="3.4" fill="#f4a132" /><circle cx="16" cy="6" r="3.4" fill="#f6ead6" />
          <circle cx="10" cy="13" r="3.4" fill="#1d8478" /><circle cx="21" cy="14" r="3.4" fill="#a32a58" />
        </pattern>
      </defs>
      <rect width="1200" height="800" fill="url(#sky)" />
      {/* the stands: two tiers, a rail between them and a roof */}
      <path d="M-60 330Q600 150 1260 330V560H-60z" fill="#0b2f33" />
      <path d="M-60 350Q600 176 1260 350V430Q600 262-60 430z" fill="url(#crowd)" />
      <path d="M-60 436Q600 268 1260 436V450Q600 284-60 450z" fill="#f6ead6" />
      <path d="M-60 452Q600 286 1260 452V540Q600 380-60 540z" fill="url(#crowd)" />
      <path d="M-60 330Q600 150 1260 330V344Q600 166-60 344z" fill="#1d5c5a" />
      {/* the boundary rope, the grass and the pitch */}
      <ellipse cx="600" cy="800" rx="980" ry="330" fill="#f6ead6" />
      <ellipse cx="600" cy="812" rx="970" ry="330" fill="url(#grass)" />
      <path d="M-80 600L240 482 330 482 120 800H-80zM430 482H520L450 800H270zM680 482H770L930 800H750zM870 482H960L1280 640V800H1080z" fill="#fff" opacity=".07" />
      <path d="M520 560H680L780 800H420z" fill="#d9b981" />
      <path d="M505 610H695M468 720H732" stroke="#fff" strokeWidth="4" />
      {[120, 1080].map((x) => (
        <g key={x} transform={`translate(${x} 70)`}>
          <circle cy="20" r="210" fill="url(#glow)" />
          <path d="M-7 40h14l10 270h-34z" fill="#16393b" />
          <rect x="-62" y="-22" width="124" height="70" rx="6" fill="#16393b" />
          {LAMPS.map(([cx, cy]) => <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r="8" fill="#fffbe9" />)}
        </g>
      ))}
    </svg>
  );
}
