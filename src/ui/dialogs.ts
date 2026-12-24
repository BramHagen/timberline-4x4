import { goalsFor, goldsInAll, goldsWith, MEDALS, ownsCar, type Best, type Logbook, type Prize } from '../game/medals'
import { clockText, gapText, unharmed, type Result } from '../game/race'
import type { CompareChoice, GhostChoice, Save } from '../game/save'
import { VEHICLES, type VehicleSpec } from '../game/vehicles'
import { VIEWS } from '../render/cameraRig'
import type { QualityName } from '../render/quality'
import { ROUTES, type RouteConfig } from '../world/routes'
import type { Board, Outcome } from '../game/board'
import { boardLine } from './board'
import { h, open } from './dom'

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
  ghost(who: GhostChoice): void
  compare(who: CompareChoice): void
}

export const VIEW_NAMES: Record<(typeof VIEWS)[number], string> = { chase: 'Close', far: 'Far', hood: 'Bonnet' }

const settingsForm = (save: Save, on: SettingsEvents, online: boolean) => [
  pick<QualityName>('Picture quality', 'quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], save.quality, on.quality, 'Pick Low if driving is not smooth. High is meant for a separate graphics card.'),
  h(
    'label.field', null, 'Sound',
    h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(save.volume), oninput: (e: Event) => on.volume(Number((e.target as HTMLInputElement).value)) }),
  ),
  pick('Camera', 'view', VIEWS.map((v) => [v, VIEW_NAMES[v]] as [Save['view'], string]), save.view, on.view),
  pick<GhostChoice>(
    'Ghost car', 'ghost', [['off', 'Off'], ['mine', 'My best'], ...(online ? [['first', 'Number one'] as [GhostChoice, string]] : [])], !online && save.ghost === 'first' ? 'mine' : save.ghost, on.ghost,
    `${online ? 'Your best run with this car, or the one that leads the Top 100,' : 'Your best run with this car'} drives along, see-through. You cannot hit it.`,
  ),
  online ? pick<CompareChoice>('Compare your time at every control with', 'compare', [['mine', 'My best'], ['first', 'Number one']], save.compare, on.compare, 'You see how many seconds you are ahead or behind. Number one is the one that leads the Top 100 with this car.') : null,
]

export const showSettings = (save: Save, online: boolean, on: SettingsEvents, closed: () => void) => {
  const d = h<HTMLDialogElement>('dialog', { 'aria-label': 'Settings' }, h('h2', null, 'Settings'), ...settingsForm(save, on, online), h('div.stack', null, h('button.button', { onclick: () => d.close() }, 'Close')))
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

export const showPause = (save: Save, online: boolean, lights: boolean, wild: boolean, on: SettingsEvents & { lights(v: boolean): void; resume(): void; reset(): void; restart(): void; menu(): void }) => {
  let then: () => void = on.resume
  const leave = (next: () => void) => () => {
    then = next
    d.close()
  }
  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog.paused', { 'aria-label': 'Paused' }, h('h2', null, 'Paused'),
    h('div.stack', null, h('button.button.main', { onclick: leave(on.resume), autofocus: true }, 'Keep driving'), h('button.button', { onclick: leave(on.reset) }, wild ? 'A few metres back, +5 s' : 'Back on the trail, +5 s'), h('button.button', { onclick: leave(on.restart) }, 'Restart route'), h('button.button', { onclick: leave(on.menu) }, 'Choose another route')),
    h('div', null, pick('Headlights', 'lights', [['off', 'Off'], ['on', 'On']], lights ? 'on' : 'off', (v) => on.lights(v === 'on')), ...settingsForm(save, on, online)),
  )
  return open(d, () => then())
}

/** How far you are, on the moment a medal is added. */
const tally = (log: Logbook, car: VehicleSpec, route: RouteConfig) => {
  const next = VEHICLES.find((v) => v.golds && !ownsCar(log, v))
  const parts = [route.dayOf ? '' : `${goldsWith(log, car)} of ${ROUTES.length} with the ${car.name}`, next ? `${goldsInAll(log)} of ${next.golds} for a new car` : ''].filter(Boolean)
  return parts.length ? ` Gold medals: ${parts.join(', ')}.` : ''
}

/** What you won and what for, with the button that shows it. */
const praise = (p: Prize): [what: string, why: string, button: string] => {
  if (p.is === 'night') return ['The night routes are open', 'You have gold on all four dry routes. Now drive them in the dark.', 'See the routes']
  const { name, golds } = p.vehicle
  if (p.is === 'car') return [`New car: the ${name}`, golds ? `You have ${golds} gold medals.` : 'You have a medal on every Extreme route. This is the car of the very first game.', 'See the car']
  const why = { gold: `You won all ${ROUTES.length} routes with it.`, clean: 'You finished a Hard route without a scratch.', extreme: 'You finished all Extreme routes with it.', platinum: `You have platinum on all ${ROUTES.length} routes with it.`, diamond: `You have diamond on all ${ROUTES.length} routes with it.` }
  return [`${p.paint.name} paint for the ${name}`, why[p.paint.prize!], 'See the colour']
}

export interface Finish {
  route: RouteConfig
  car: VehicleSpec
  result: Result
  /** Your best with this car until now. */
  before: Best | null
  /** Everything until now, this run included. */
  log: Logbook
  /** The first gold on this route with this car. */
  newGold: boolean
  won: Prize[]
  /** Nothing if there is no leaderboard. */
  board: Board | null
}

export const showResult = ({ route, car, result: r, before, log, newGold, won, board }: Finish, on: { again(): void; menu(prize?: Prize): void; send(tell: (o: Outcome) => void): void; top(): void }) => {
  let then: () => void = () => on.menu(won[0])
  const leave = (next: () => void) => () => {
    then = next
    d.close()
  }
  const record = !before || r.time < before.time
  // The next one up.
  const goals = goalsFor(route, log.best[car.id][route.id])
  const next = goals[(r.medal ? goals.findIndex(([m]) => m === r.medal) : goals.length) - 1]
  const line = before ? (record ? `${(before.time - r.time).toFixed(1)} s faster than your best` : `Your best is ${clockText(before.time)}`) : `Your first time here with the ${car.name}`
  const care = r.wrecks ? `${r.wrecks} ${r.wrecks === 1 ? 'wreck' : 'wrecks'}` : unharmed(r) ? 'Not a scratch' : `${Math.round(r.damage)}% damage`
  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog.result', { 'aria-label': 'Result' },
    h('h2', null, `${route.name} finished`),
    h(
      'div.total', null, h('b', null, clockText(r.time)),
      h('span', null, h(`i.medal.${r.medal ?? 'none'}`), h('strong', null, r.medal ? MEDALS[r.medal] : 'No medal yet'), h('br'), line),
    ),
    h('p.note', null, `${care}${r.resets ? `, ${r.resets} ${r.resets === 1 ? 'reset' : 'resets'}` : ''}.${next ? ` ${MEDALS[next[0]]} is ${clockText(next[1], next[0] === 'diamond' ? 1 : 0)}.` : ''}${newGold ? tally(log, car, route) : ''}`),
    ...won.map(praise).map(([what, why]) => h('p.prize', null, h('strong', null, what), why)),
    board && boardLine(board, car, on),
    h(
      'table.splits', null,
      h('thead', null, h('tr', null, h('th', null, 'Control'), h('th', null, 'Leg'), h('th', null, 'Time'), before ? h('th', null, 'Best') : null)),
      h('tbody', null, ...r.splits.map((t, i) => {
        const gap = before ? t - before.splits[i] : 0
        return h('tr', null, h('td', null, i === r.splits.length - 1 ? 'Finish' : String(i + 1)), h('td', null, clockText(t - (r.splits[i - 1] ?? 0))), h('td', null, clockText(t)), before ? h(`td.${gap <= 0 ? 'quick' : 'slow'}`, null, gapText(gap)) : null)
      })),
    ),
    h('div.row', null, h('button.button.main', { onclick: leave(on.again), autofocus: true }, 'Drive again'), h('button.button', { onclick: leave(() => on.menu(won[0])) }, won[0] ? praise(won[0])[2] : 'Choose a route')),
  )
  return open(d, () => then())
}
