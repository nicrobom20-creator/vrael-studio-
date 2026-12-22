export const mark =
  '<svg aria-hidden="true" viewBox="0 0 56 44"><path fill="currentColor" d="M0 5h14l12 22-7 13zM21 43 43 1h13L34 43z"/></svg>'
export const star =
  '<svg aria-hidden="true" viewBox="0 0 40 40"><path fill="currentColor" d="M17 0h6l-.5 14 9.6-10.2 4.1 4.1L26 17.5 40 17v6l-14-.5 10.2 9.6-4.1 4.1L22.5 26l.5 14h-6l.5-14-9.6 10.2-4.1-4.1L14 22.5 0 23v-6l14 .5L3.8 7.9l4.1-4.1L17.5 14z"/></svg>'
export const arrow = (direction = 'out') =>
  `<svg aria-hidden="true" class="arrow ${direction}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M5 5h14v14"/></svg>`
export const letters = (text) => Array.from(text, (x, i) => `<i style="--i:${i}">${x}</i>`).join('')
