type Child = Node | string | null | undefined | false
type Props = Record<string, unknown>

/** Makes an element: h('button.big', { onclick }, 'Text'). */
export const h = <T extends HTMLElement = HTMLElement>(tag: string, props?: Props | null, ...children: Child[]): T => {
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name) as T
  if (classes.length) el.className = classes.join(' ')
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k in el && k !== 'style') (el as unknown as Props)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children) if (c) el.append(c)
  return el
}

/** Shows a window over everything else. */
export const open = (d: HTMLDialogElement, onclose: () => void = () => {}) => {
  document.body.append(d)
  d.addEventListener('close', () => {
    d.remove()
    onclose()
  })
  d.showModal()
  // The focused button may be at the bottom; start reading at the top.
  d.scrollTop = 0
  return d
}

/** An iPhone zooms in or shows its magnifier on quick taps, whatever the styles say. This stops that; pointer events still arrive, clicks do not. */
export const ownTouch = (el: HTMLElement) => el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })

/** Writes text only when it changed, so the browser has nothing to do most frames. */
export const setText = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text
}

const ICONS = {
  prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', pause: 'M8 5v14M16 5v14',
  reset: 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4', left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6',
  lock: 'M5.5 11h13v9h-13zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11', check: 'M5 12.5l5 5 9-11',
  gift: 'M5 12h14v8H5zM3.5 8h17v4h-17zM12 8v12M12 8C8 8 7 3.5 9.5 3.5S12 8 12 8s0-4.5 2.5-4.5S16 8 12 8',
  gear: 'M12 5.8a6.2 6.2 0 1 0 0 12.4a6.2 6.2 0 0 0 0-12.4zM12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.4 5.4l1.3 1.3M17.3 17.3l1.3 1.3M5.4 18.6l1.3-1.3M17.3 6.7l1.3-1.3M12 11.9v.2',
}
export const icon = (name: keyof typeof ICONS): SVGElement => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('aria-hidden', 'true')
  s.innerHTML = `<path d="${ICONS[name]}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/>`
  return s
}
