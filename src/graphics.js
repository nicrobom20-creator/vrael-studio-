export const mark =
  '<svg aria-hidden="true" viewBox="0 0 56 44"><path fill="currentColor" d="M0 2L22 15 19 43ZM20.5 43L26 15 55 0Z"/></svg>'
export const star =
  '<svg aria-hidden="true" viewBox="0 0 40 40"><path fill="currentColor" d="M17 0h6l-.5 14 9.6-10.2 4.1 4.1L26 17.5 40 17v6l-14-.5 10.2 9.6-4.1 4.1L22.5 26l.5 14h-6l.5-14-9.6 10.2-4.1-4.1L14 22.5 0 23v-6l14 .5L3.8 7.9l4.1-4.1L17.5 14z"/></svg>'
export const arrow = (direction = 'out') =>
  `<svg aria-hidden="true" class="arrow ${direction}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M5 5h14v14"/></svg>`
export const letters = (text) => Array.from(text, (x, i) => `<i style="--i:${i}">${x}</i>`).join('')

// Original two-line display lettering. Each path is independently motion-safe.
export const signature = `<svg viewBox="0 0 654 236" aria-hidden="true" fill="currentColor" fill-rule="evenodd">
 <g>
  <path d="M0 2H32L60 81 88 2H120L77 112H43Z"/>
  <path d="M125 2H188Q230 2 230 39Q230 62 206 71L233 112H197L173 76H156V112H125ZM156 26V52H185Q199 52 199 39Q199 26 185 26Z"/>
  <path d="M237 112L281 2H316L360 112H328L320 92H277L269 112ZM285 69H312L298.5 30Z"/>
  <path d="M364 2H463V26H395V45H457V68H395V88H464V112H364Z"/>
  <path d="M473 2H504V86H565V112H473Z"/>
  <g class="velocity" fill="#365dff"><path d="M577 2H596L572 51H553Z"/><path d="M605 2H624L600 51H581Z"/><path d="M633 2H652L628 51H609Z"/></g>
 </g>
 <g><g transform="translate(0 122)">
  <path d="M2 76H34C35 86 43 92 60 92C74 92 81 89 81 82C81 76 74 74 61 72L41 69C16 65 4 54 4 36C4 13 24 0 56 0C88 0 109 11 111 36H80C78 27 70 23 56 23C42 23 36 27 36 33C36 38 40 41 54 43L74 46C102 50 114 60 114 79C114 103 93 114 59 114C25 114 4 103 2 76Z"/>
  <path d="M115 2H226V28H186V112H155V28H115Z"/>
  <path d="M232 2H263V62Q263 88 289 88Q315 88 315 62V2H346V63Q346 114 289 114Q232 114 232 63Z"/>
  <path d="M357 2H411Q477 2 477 57Q477 112 411 112H357ZM388 27V87H410Q445 87 445 57Q445 27 410 27Z"/>
  <path d="M486 2H517V112H486Z"/>
  <path d="M526 57C526 22 550 0 589 0S652 22 652 57 628 114 589 114 526 92 526 57ZM558 57C558 77 569 89 589 89S620 77 620 57 609 25 589 25 558 37 558 57Z"/>
 </g></g></svg>`
