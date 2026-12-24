import { collecting, DRY, dryGolds, EXTREME, extremesWith, goldsInAll, knownCars, knownPaints, medalFor, medalsWith, MEDALS, ownsCar, ownsPaint, ownsRoute, type Prize } from '../game/medals'
import { clockText } from '../game/race'
import type { Save } from '../game/save'
import { statsOf, VEHICLES, type Paint, type VehicleSpec, type VehicleStats } from '../game/vehicles'
import { EVERY_ROUTE, groupOf, GROUPS, ROUTES, type RouteConfig } from '../world/routes'
import { Recent, sheetFor, worldFor } from '../world/worlds'
import { h, icon } from './dom'
import { drawCourse, routeMap, type RouteMap } from './map'

export const FONT = "'National Park Variable', 'Trebuchet MS', sans-serif"
const maps = new Recent<Promise<RouteMap>>(4)
export const mapFor = (cfg: RouteConfig): Promise<RouteMap> => maps.get(cfg.id, () => Promise.all([worldFor(cfg), sheetFor(cfg)]).then(([w, sheet]) => routeMap(w, sheet)))

const STATS: [keyof VehicleStats, string][] = [['speed', 'Top speed'], ['acceleration', 'Acceleration'], ['handling', 'Handling'], ['offroad', 'Rough ground'], ['toughness', 'Toughness']]

export interface MenuEvents {
  route(cfg: RouteConfig): void
  vehicle(spec: VehicleSpec): void
  paint(paint: Paint): void
  drive(): void
  settings(): void
  help(): void
  unlocks(): void
  /** Only there if there is a leaderboard. */
  board?(): void
}

/** The start screen: a map with the routes on the left, the car and its card on the right. */
export class Menu {
  readonly root: HTMLElement
  private readonly canvas = h<HTMLCanvasElement>('canvas')
  private readonly scale = h('p.scale')
  private readonly about = h('p.about', { 'aria-live': 'polite' })
  private readonly weather = h('div.pick', { role: 'radiogroup', 'aria-label': 'Weather or night' })
  private readonly routes = h('div.routes', { role: 'radiogroup', 'aria-label': 'Route' })
  private readonly garage = h('section.garage', { 'aria-label': 'Vehicle' })
  private drawing = 0
  /** The car in the picture. It can be one you have not won yet, and those are never saved as your choice. */
  private looking: VehicleSpec
  /** A route you still have to win, only to see it. */
  private exploring: RouteConfig | null = null
  /** A colour you have not won yet, only to see it. */
  private trying: Paint | null = null
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private readonly save: Save,
    private readonly on: MenuEvents,
  ) {
    this.looking = VEHICLES.find((v) => v.id === save.vehicle)!
    this.root = h(
      'main.menu', { hidden: true },
      h('section.sheet', { 'aria-label': 'Routes' }, h('header', null, h('h1', null, 'Timberline 4x4'), this.scale), h('div.frame', null, h('div.map', { role: 'img', 'aria-label': 'Map of the chosen route' }, this.canvas)), this.about, h('div.trips', null, this.weather, this.routes)),
      this.garage,
      h('nav.tools', null, h('button.chip', { 'aria-label': 'Unlocks', title: 'Unlocks', onclick: () => on.unlocks() }, h('span.long', null, 'Unlocks'), h('span.short', null, icon('gift') as unknown as Node)), on.board ? h('button.chip', { onclick: () => on.board!() }, 'Top 100') : null, h('button.chip', { onclick: () => on.help() }, h('span.long', null, 'How to drive'), h('span.short', null, 'Help')), h('button.chip', { 'aria-label': 'Settings', title: 'Settings', onclick: () => on.settings() }, h('span.long', null, 'Settings'), h('span.short', null, icon('gear') as unknown as Node))),
    )
    this.showVehicle()
  }

  get route(): RouteConfig {
    return this.exploring ?? EVERY_ROUTE.find((r) => r.id === this.save.route)!
  }
  get vehicle(): VehicleSpec {
    return this.looking
  }
  get paint(): Paint {
    return this.trying ?? this.vehicle.paints[this.save.paint[this.vehicle.id] ?? 0]
  }
  /** False for a car or a route you still have to win. */
  get ready(): boolean {
    return ownsCar(this.save, this.vehicle) && ownsRoute(this.save, this.route)
  }

  /** Puts something you just won in the picture, ready to drive. */
  take(prize: Prize) {
    if (prize.is === 'night') {
      this.save.route = EVERY_ROUTE.find((r) => r.dayOf === this.route.id)!.id
      return
    }
    const { vehicle } = prize
    this.looking = vehicle
    this.save.vehicle = vehicle.id
    if (prize.is === 'paint') this.save.paint[vehicle.id] = vehicle.paints.indexOf(prize.paint)
  }

  show() {
    this.root.hidden = false
    // A run can bring medals, and medals can bring a car or a colour.
    this.showVehicle()
    this.showRoutes()
    void this.showMap()
    this.routes.querySelector(':checked')?.closest('label')?.scrollIntoView({ block: 'nearest' })
    // Ready for Enter. Without a keyboard the focus ring would only be clutter.
    if (!matchMedia('(pointer: coarse)').matches) this.root.querySelector<HTMLElement>('.go')?.focus({ preventScroll: true })
  }

  hide() {
    this.root.hidden = true
    this.trying = this.exploring = null
    this.drawing++
  }

  private choose(r: RouteConfig) {
    const open = this.ready
    this.exploring = ownsRoute(this.save, r) ? null : r
    if (!this.exploring) this.save.route = r.id
    this.describe()
    if (this.ready !== open) this.showVehicle()
    this.on.route(r)
    void this.showMap()
  }

  private describe() {
    const { route } = this
    const best = this.save.best[this.vehicle.id]?.[route.id]
    // There are more medals than three, but you only get to know the next one.
    const medal = best && medalFor(route, best.time)
    const secret = medal === 'gold' ? ` Platinum: ${clockText(route.platinum, 0)}.` : medal === 'platinum' && route.creator ? ` The creator's time: ${clockText(route.creator)}.` : ''
    this.about.textContent = route.blurb + secret
  }

  private showRoutes() {
    const { difficulty } = this.route
    const group = groupOf(this.route)
    this.describe()
    this.weather.replaceChildren(
      ...GROUPS.map(([id, name]) =>
        h(`label${EVERY_ROUTE.some((r) => groupOf(r) === id && ownsRoute(this.save, r)) ? '' : '.shut'}`, null, h('input', {
          type: 'radio', name: 'weather', value: id, checked: id === group,
          onchange: () => {
            // The same kind of route in other weather.
            this.choose(EVERY_ROUTE.find((r) => groupOf(r) === id && r.difficulty === difficulty)!)
            this.showRoutes()
            this.weather.querySelector<HTMLElement>(':checked')?.focus({ preventScroll: true })
          },
        }), name),
      ),
    )
    this.routes.replaceChildren(
      ...EVERY_ROUTE.filter((r) => groupOf(r) === group).map((r) => {
        const best = this.save.best[this.vehicle.id]?.[r.id]
        const medal = best && medalFor(r, best.time)
        return h(
          'label.route', null,
          h('input', {
            type: 'radio', name: 'route', value: r.id, checked: r === this.route,
            onchange: () => this.choose(r),
          }),
          h('strong', null, r.name),
          h('span.facts', null, h('small', null, `${r.difficulty}, ${r.km.toFixed(1)} km`), h('small', null, h(`i.medal.${medal ?? 'none'}`), best ? h('b', null, clockText(best.time)) : `Gold: ${clockText(r.medals[0], 0)}`, medal ? h('span.unseen', null, ` ${MEDALS[medal]}`) : null)),
        )
      }),
    )
  }

  /** Lays the map down, then prints the course over it in one stroke. */
  private async showMap() {
    const turn = ++this.drawing
    const route = this.route
    const ready = mapFor(route)
    const wait = setTimeout(() => (this.canvas.style.opacity = '0.35'), 120)
    const map = await ready
    clearTimeout(wait)
    if (turn !== this.drawing) return
    this.canvas.style.opacity = '1'
    const size = Math.max(320, Math.round((this.canvas.clientWidth || 640) * Math.min(2, devicePixelRatio)))
    this.canvas.width = this.canvas.height = size
    const g = this.canvas.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    const css = (this.canvas.clientWidth || 640) / map.base.width
    const bar = h('i')
    bar.style.width = `${Math.round(200 * map.scale * css)}px`
    this.scale.replaceChildren('200 m', bar)
    const start = performance.now()
    const draw = (now: number) => {
      if (turn !== this.drawing) return
      const t = this.still ? 1 : Math.min(1, (now - start) / 1100)
      g.drawImage(map.base, 0, 0, size, size)
      drawCourse(g, map, size, FONT, 1 - (1 - t) ** 3)
      if (t < 1) requestAnimationFrame(draw)
    }
    draw(start)
    // The numbers need the right letters. On a slow connection those can be later than the map.
    await document.fonts.load(`700 20px ${FONT}`).catch(() => {})
    draw(performance.now())
  }

  private step(by: number) {
    const cars = knownCars(this.save)
    const next = cars[(cars.indexOf(this.vehicle) + by + cars.length) % cars.length]
    this.looking = next
    this.trying = null
    if (ownsCar(this.save, next)) this.save.vehicle = next.id
    this.showVehicle(by)
    // Every car has its own medals.
    this.showRoutes()
    this.on.vehicle(next)
  }

  private showVehicle(focus = 0) {
    const v = this.vehicle
    const log = this.save
    const stats = statsOf(v)
    const before = [...this.garage.querySelectorAll<HTMLElement>('.stat i')].map((i) => i.style.getPropertyValue('--v'))
    const bars = STATS.map(([key, name], k) => {
      const bar = h('i', { role: 'meter', 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(stats[key] * 100) })
      bar.style.setProperty('--v', before[k] || '0')
      requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--v', stats[key].toFixed(3))))
      return h('div.stat', null, h('span', null, name), bar)
    })
    const now = collecting(log, v)
    const count = medalsWith(now, log, v)
    const kind = h('p')
    const HOW = {
      clean: 'Hard route without a scratch',
      extreme: `Finish all ${EXTREME.length} Extreme routes, now ${extremesWith(log, v)}`,
      gold: `Win all ${ROUTES.length} gold medals, now ${medalsWith('gold', log, v)}`,
      platinum: `Win all ${ROUTES.length} platinum medals, now ${medalsWith('platinum', log, v)}`,
      creator: `Win all ${ROUTES.length} creator medals, now ${medalsWith('creator', log, v)}`,
    }
    const describe = () =>
      kind.replaceChildren(
        ...(this.trying
          ? [HOW[this.trying.prize!]]
          : [`${v.kind} `, h('span.tally', { title: `${MEDALS[now]} on ${count} of ${ROUTES.length} routes with this car` }, h(`i.medal.${now}`), h('span', null, `${count}/${ROUTES.length}`), h('span.unseen', null, ` ${now} medals`))]),
      )
    describe()
    const prev = h('button', { 'aria-label': 'Previous vehicle', onclick: () => this.step(-1) }, icon('prev') as unknown as Node)
    const next = h('button', { 'aria-label': 'Next vehicle', onclick: () => this.step(1) }, icon('next') as unknown as Node)
    this.garage.replaceChildren(
      h(
        'div', null,
        h('div.who', null, prev, h('div', { 'aria-live': 'polite' }, h('h2', null, v.name), kind), next),
        h('p.blurb', null, v.blurb),
        h(
          'div.paints', { role: 'radiogroup', 'aria-label': 'Paint' },
          ...knownPaints(log, v).map((p) => {
            const mine = ownsPaint(log, v, p)
            return h(`label${p.finish ? `.${p.finish}` : ''}`, { title: p.name, style: `--c:${p.color}` }, h('input', {
              type: 'radio', name: 'paint', checked: p === this.paint, 'aria-label': mine ? p.name : `${p.name}, not won yet`,
              onchange: () => {
                this.trying = mine ? null : p
                if (mine) this.save.paint[v.id] = v.paints.indexOf(p)
                describe()
                this.on.paint(p)
              },
            }), mine ? null : (icon('lock') as unknown as Node))
          }),
        ),
      ),
      h('div.stats', null, ...bars),
      this.ready
        ? h('button.go', { onclick: () => this.on.drive() }, 'Drive')
        : h('button.go.locked', { disabled: true }, icon('lock') as unknown as Node, ...(ownsCar(log, v)
          ? [h('b', null, `${dryGolds(log)} of ${DRY.length}`), h('span', null, ' dry routes with gold to unlock')]
          : [h('b', null, `${goldsInAll(log)} of ${v.golds}`), h('span', null, ' gold medals to unlock')])),
    )
    if (focus) (focus < 0 ? prev : next).focus()
  }
}
