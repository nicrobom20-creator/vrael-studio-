export const mark =
  '<svg aria-hidden="true" viewBox="0 0 56 44"><path fill="currentColor" d="M0 5h14l12 22-7 13zM21 43 43 1h13L34 43z"/></svg>'
export const star =
  '<svg aria-hidden="true" viewBox="0 0 40 40"><path fill="currentColor" d="M17 0h6l-.5 14 9.6-10.2 4.1 4.1L26 17.5 40 17v6l-14-.5 10.2 9.6-4.1 4.1L22.5 26l.5 14h-6l.5-14-9.6 10.2-4.1-4.1L14 22.5 0 23v-6l14 .5L3.8 7.9l4.1-4.1L17.5 14z"/></svg>'
export const arrow = (direction = 'out') =>
  `<svg aria-hidden="true" class="arrow ${direction}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M5 5h14v14"/></svg>`
export const letters = (text) => Array.from(text, (x, i) => `<i style="--i:${i}">${x}</i>`).join('')
export function aura() {
  let seed = 5
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const lines = Array.from({ length: 95 }, (_, i) => {
    const f = i / 95
    return `<path opacity="${0.06 + rand() * 0.32}" stroke-width="${0.25 + rand() * 0.86}" d="M0 ${655 + f * 360} C 430 ${475 + f * 510}, 700 ${1020 - f * 302}, 1600 ${200 + f * 410}"/>`
  })
  const dust = Array.from(
    { length: 2000 },
    () =>
      `<circle cx="${rand() * 1600}" cy="${rand() * 1000}" r="${rand() ** 3 * 1.35 + 0.3}" opacity="${rand() * 0.85}"/>`,
  )
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1200" viewBox="0 0 1600 1000"><g fill="#89adff">${dust.join('')}</g><g stroke="#4879ff" fill="none">${lines.join('')}</g></svg>`,
  )
}
