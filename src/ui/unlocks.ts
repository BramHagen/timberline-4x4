import { carProgress, DRY, EXTREME, knownCars, nightProgress, paintProgress, prizePaints, reached, type Progress } from '../game/medals'
import type { Save } from '../game/save'
import { VEHICLES, type Paint, type VehicleSpec } from '../game/vehicles'
import { ROUTES } from '../world/routes'
import { h, icon, open } from './dom'

const FOR: Record<NonNullable<Paint['prize']>, string> = {
  clean: 'Finish a Hard route without a scratch',
  extreme: `Finish all ${EXTREME.length} Extreme routes`,
  gold: `Win gold on all ${ROUTES.length} routes`,
  platinum: `Win platinum on all ${ROUTES.length} routes`,
  creator: `Be as fast as the creator on all ${ROUTES.length} routes`,
}

const row = (what: string, how: string, progress: Progress, paint?: Paint) => {
  const [have, need] = progress
  const won = reached(progress)
  return h(
    `li${won ? '.won' : ''}`, null,
    paint ? h(`i.swatch${paint.finish ? `.${paint.finish}` : ''}`, { style: `--c:${paint.color}` }) : (icon(won ? 'check' : 'lock') as unknown as Node),
    h('div', null, h('strong', null, what), h('small', null, how)),
    h('b', null, won ? 'Unlocked' : `${have} of ${need}`),
    won ? null : h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: `transform:scaleX(${have / need})` })),
  )
}

/** The name of a secret car stays a secret until you have it. */
const carRow = (save: Save, v: VehicleSpec) => {
  const progress = carProgress(save, v)
  if (v.secret) return row(reached(progress) ? `Secret unlock: the ${v.name}` : 'Secret unlock', `Win a medal on all ${EXTREME.length} Extreme routes`, progress)
  return row(`New car: the ${v.name}`, `Win ${v.golds} gold medals`, progress)
}

/** Everything you can win, what for, and how far you are. The paint is per car, starting with the one in the picture. */
export const showUnlocks = (save: Save, at: VehicleSpec, closed: () => void) => {
  const paints = h('ul.unlocks', { 'aria-live': 'polite' })
  const show = (v: VehicleSpec) => paints.replaceChildren(...prizePaints(v).map((p) => row(`${p.name} paint`, FOR[p.prize!], paintProgress(save, v, p), p)))
  const cars = h<HTMLSelectElement>('select', { onchange: () => show(VEHICLES.find((v) => v.id === cars.value)!) }, ...knownCars(save).map((v) => h('option', { value: v.id, selected: v === at }, v.name)))
  show(at)
  const [car, secret] = [VEHICLES.filter((v) => v.golds), VEHICLES.filter((v) => v.secret)]
  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog', { 'aria-label': 'Unlocks' }, h('h2', null, 'Unlocks'),
    h('p.whose', null, 'All cars together'),
    h('ul.unlocks', null, ...car.map((v) => carRow(save, v)), row('Night routes', `Win gold on all ${DRY.length} dry routes`, nightProgress(save)), ...secret.map((v) => carRow(save, v))),
    h('label.whose', null, 'Paint for the', cars), paints,
    h('div.stack', null, h('button.button', { onclick: () => d.close(), autofocus: true }, 'Close')),
  )
  return open(d, closed)
}
