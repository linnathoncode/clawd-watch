// The slim band's marks: no Clawd, just three clay dots circling, like Claude's thinking dots,
// on a 16×11 grid. Two of them: `orbit` for work under way, and `slow`, dimmer and slower, for
// servers and sleep. MINIS[mark] is a whole SVG, its CSS scoped by class.
;(() => {
  const CLAY = '#D97757'

  const orbit = (id, dur, dim) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 11" class="mini-${id}" role="img" aria-label="${id} mark"><style>
    .mini-${id} g{transform-box:view-box;transform-origin:8px 5.5px;animation:mini-${id} ${dur}s cubic-bezier(.45,.05,.55,.95) infinite}
    .mini-${id} g+g{animation-delay:-${(dur * 0.09).toFixed(2)}s} .mini-${id} g+g+g{animation-delay:-${(dur * 0.18).toFixed(2)}s}
    @keyframes mini-${id}{to{transform:rotate(360deg)}}
    @media (prefers-reduced-motion:reduce){.mini-${id} g{animation:none!important}}
  </style>${[[1.5, 1], [1.15, 0.7], [0.85, 0.45]]
    .map(([r, o]) => `<g><circle cx="8" cy="2" r="${r}" fill="${CLAY}" opacity="${(o * dim).toFixed(2)}"/></g>`).join('')}</svg>`

  window.MINIS = {
    orbit: orbit('orbit', 1.4, 1),
    slow: orbit('slow', 3.6, 0.6),
  }
})()
