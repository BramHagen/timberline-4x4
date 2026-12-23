import { goldsInAll, goldsWith, ownsCar, type Best, type Bests, type Prize } from '../game/medals'
import { clockText, gapText, type Result } from '../game/race'
import type { Save } from '../game/save'
import { VEHICLES, type VehicleSpec } from '../game/vehicles'
import { VIEWS } from '../render/cameraRig'
import type { QualityName } from '../render/quality'
import { ROUTES, type RouteConfig } from '../world/routes'
import { h } from './dom'

const open = (d: HTMLDialogElement, onclose: () => void) => {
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

const pick = <T extends string>(title: string, name: string, options: [T, string][], value: T, set: (v: T) => void, note = '') =>
  h(
    'fieldset', null, h('legend', null, title),
    h('div.pick', null, ...options.map(([v, label]) => h('label', null, h('input', { type: 'radio', name, checked: v === value, onchange: () => set(v) }), label))),
    note ? h('p.note', null, note) : null,
  )

export interface SettingsEvents {
  quality(q: QualityName): void
  volume(v: number): void
  view(v: Save['view']): void
}

export const VIEW_NAMES: Record<(typeof VIEWS)[number], string> = { chase: 'Close', far: 'Far', hood: 'Bonnet' }

const settingsForm = (save: Save, on: SettingsEvents) => [
  pick<QualityName>('Picture quality', 'quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], save.quality, on.quality, 'Pick Low if driving is not smooth. High is meant for a separate graphics card.'),
  h(
    'label.field', null, 'Sound',
    h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(save.volume), oninput: (e: Event) => on.volume(Number((e.target as HTMLInputElement).value)) }),
  ),
  pick('Camera', 'view', VIEWS.map((v) => [v, VIEW_NAMES[v]] as [Save['view'], string]), save.view, on.view),
]

export const showSettings = (save: Save, on: SettingsEvents, closed: () => void) => {
  const d = h<HTMLDialogElement>('dialog', { 'aria-label': 'Settings' }, h('h2', null, 'Settings'), ...settingsForm(save, on), h('div.stack', null, h('button.button', { onclick: () => d.close() }, 'Close')))
  return open(d, closed)
}

export const showHelp = (touch: boolean, closed: () => void) => {
  const thumbs: [string, string][] = [
    ['Left thumb', 'Steer'], ['Right thumb', 'Gas and brake. Keep braking to reverse'],
    ['Stuck?', 'A button appears that puts you back on the trail, or a few metres back if there is none. It adds 5 seconds'], ['Pause', 'Headlights, camera, sound and picture quality'],
  ]
  const rows: [string[], string][] = [
    [['W', '\u2191'], 'Gas'], [['S', '\u2193'], 'Brake, then reverse'], [['A', 'D'], 'Steer (or \u2190 and \u2192)'], [['Space'], 'Handbrake'],
    [['R'], 'Back on the trail, adds 5 seconds'], [['C'], 'Change camera'], [['L'], 'Headlights'], [['B'], 'Look back'], [['H'], 'Horn'], [['Esc'], 'Pause'],
  ]
  const d = h<HTMLDialogElement>(
    'dialog', { 'aria-label': 'How to drive' }, h('h2', null, 'How to drive'),
    h('p', { style: 'margin-bottom:12px' }, 'Drive between the flags of every control, in order, and get back to the finish. The purple arrow points to the next one. Hitting trees damages the car: at 100% it is a wreck, and you start again from the last control while the clock keeps running.'),
    h('p', { style: 'margin-bottom:12px' }, h('strong', null, 'Extreme routes have no trail. '), 'You choose your own way and may reach a control from any side. On the map green is thick forest, yellow is open ground, and light blue is water you can drive through.'),
    h('table.keys', null, h('tbody', null, ...(touch ? thumbs.map(([where, what]) => h('tr', null, h('td', null, h('strong', null, where)), h('td', null, what))) : rows.map(([keys, what]) => h('tr', null, h('td', null, ...keys.map((k) => h('kbd', null, k))), h('td', null, what)))))),
    touch ? null : h('p.note', { style: 'margin-bottom:16px' }, 'A gamepad works too: triggers for gas and brake, left stick to steer. On a phone you get buttons on the screen.'),
    h('div.stack', null, h('button.button', { onclick: () => d.close() }, 'Close')),
  )
  return open(d, closed)
}

export const showPause = (save: Save, lights: boolean, wild: boolean, on: SettingsEvents & { lights(v: boolean): void; resume(): void; reset(): void; restart(): void; menu(): void }) => {
  let then: () => void = on.resume
  const leave = (next: () => void) => () => {
    then = next
    d.close()
  }
  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog.paused', { 'aria-label': 'Paused' }, h('h2', null, 'Paused'),
    h('div.stack', null, h('button.button.main', { onclick: leave(on.resume), autofocus: true }, 'Keep driving'), h('button.button', { onclick: leave(on.reset) }, wild ? 'A few metres back, +5 s' : 'Back on the trail, +5 s'), h('button.button', { onclick: leave(on.restart) }, 'Restart route'), h('button.button', { onclick: leave(on.menu) }, 'Choose another route')),
    h('div', null, pick('Headlights', 'lights', [['off', 'Off'], ['on', 'On']], lights ? 'on' : 'off', (v) => on.lights(v === 'on')), ...settingsForm(save, on)),
  )
  return open(d, () => then())
}

/** How far you are, on the moment a medal is added. */
const tally = (best: Bests, car: VehicleSpec) => {
  const next = VEHICLES.find((v) => !ownsCar(best, v))
  return ` Gold medals: ${goldsWith(best, car)} of ${ROUTES.length} with the ${car.name}${next ? `, ${goldsInAll(best)} of ${next.golds} for a new car` : ''}.`
}

export interface Finish {
  route: RouteConfig
  car: VehicleSpec
  result: Result
  /** Your best with this car until now. */
  before: Best | null
  /** All times, this one included. */
  best: Bests
  /** The first gold on this route with this car. */
  newGold: boolean
  won: Prize[]
}

export const showResult = ({ route, car, result: r, before, best, newGold, won }: Finish, on: { again(): void; menu(prize?: Prize): void }) => {
  let then: () => void = () => on.menu(won[0])
  const leave = (next: () => void) => () => {
    then = next
    d.close()
  }
  const record = !before || r.time < before.time
  const medal = r.medal ? { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }[r.medal] : null
  const next = !r.medal ? route.medals[2] : r.medal === 'bronze' ? route.medals[1] : r.medal === 'silver' ? route.medals[0] : null
  const line = before ? (record ? `${(before.time - r.time).toFixed(1)} s faster than your best` : `Your best is ${clockText(before.time)}`) : `Your first time here with the ${car.name}`
  const care = r.wrecks ? `${r.wrecks} ${r.wrecks === 1 ? 'wreck' : 'wrecks'}` : r.damage < 1 ? 'Not a scratch' : `${Math.round(r.damage)}% damage`
  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog.result', { 'aria-label': 'Result' },
    h('h2', null, `${route.name} finished`),
    h(
      'div.total', null, h('b', null, clockText(r.time)),
      h('span', null, h(`i.medal.${r.medal ?? 'none'}`), h('strong', null, medal ?? 'No medal yet'), h('br'), line),
    ),
    h('p.note', null, `${care}${r.resets ? `, ${r.resets} ${r.resets === 1 ? 'reset' : 'resets'}` : ''}.${next ? ` ${r.medal === 'silver' ? 'Gold' : r.medal === 'bronze' ? 'Silver' : 'Bronze'} is ${clockText(next, 0)}.` : ''}${newGold ? tally(best, car) : ''}`),
    ...won.map(({ vehicle, paint }) => h('p.prize', null, h('strong', null, paint ? `${paint.name} paint for the ${vehicle.name}` : `New car: the ${vehicle.name}`), paint ? `You won all ${ROUTES.length} routes with it.` : `You have ${vehicle.golds} gold medals.`)),
    h(
      'table.splits', null,
      h('thead', null, h('tr', null, h('th', null, 'Control'), h('th', null, 'Leg'), h('th', null, 'Time'), before ? h('th', null, 'Best') : null)),
      h('tbody', null, ...r.splits.map((t, i) => {
        const gap = before ? t - before.splits[i] : 0
        return h('tr', null, h('td', null, i === r.splits.length - 1 ? 'Finish' : String(i + 1)), h('td', null, clockText(t - (r.splits[i - 1] ?? 0))), h('td', null, clockText(t)), before ? h(`td.${gap <= 0 ? 'quick' : 'slow'}`, null, gapText(gap)) : null)
      })),
    ),
    h('div.row', null, h('button.button.main', { onclick: leave(on.again), autofocus: true }, 'Drive again'), h('button.button', { onclick: leave(() => on.menu(won[0])) }, won[0] ? (won[0].paint ? 'See the colour' : 'See the car') : 'Choose a route')),
  )
  return open(d, () => then())
}
