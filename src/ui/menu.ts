import { goldsInAll, goldsWith, medalFor, ownsCar, ownsPaint, type Prize } from '../game/medals'
import { clockText } from '../game/race'
import type { Save } from '../game/save'
import { statsOf, VEHICLES, type Paint, type VehicleSpec, type VehicleStats } from '../game/vehicles'
import { ROUTES, WEATHERS, type RouteConfig } from '../world/routes'
import { Recent, sheetFor, worldFor } from '../world/worlds'
import { h, icon } from './dom'
import { drawCourse, routeMap, type RouteMap } from './map'

export const FONT = "'National Park Variable', 'Trebuchet MS', sans-serif"
const maps = new Recent<Promise<RouteMap>>(4)
export const mapFor = (cfg: RouteConfig): Promise<RouteMap> => maps.get(cfg.id, () => Promise.all([worldFor(cfg), sheetFor(cfg)]).then(([w, sheet]) => routeMap(w, sheet)))

const STATS: [keyof VehicleStats, string][] = [['speed', 'Top speed'], ['acceleration', 'Acceleration'], ['handling', 'Handling'], ['offroad', 'Rough ground'], ['toughness', 'Toughness']]
const LABEL = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

export interface MenuEvents {
  route(cfg: RouteConfig): void
  vehicle(spec: VehicleSpec): void
  paint(paint: Paint): void
  drive(): void
  settings(): void
  help(): void
}

/** The start screen: a map with the routes on the left, the car and its card on the right. */
export class Menu {
  readonly root: HTMLElement
  private readonly canvas = h<HTMLCanvasElement>('canvas')
  private readonly scale = h('p.scale')
  private readonly about = h('p.about', { 'aria-live': 'polite' })
  private readonly weather = h('div.pick', { role: 'radiogroup', 'aria-label': 'Weather' })
  private readonly routes = h('div.routes', { role: 'radiogroup', 'aria-label': 'Route' })
  private readonly garage = h('section.garage', { 'aria-label': 'Vehicle' })
  private drawing = 0
  /** The car in the picture. It can be one you have not won yet, and those are never saved as your choice. */
  private looking: VehicleSpec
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
      h('nav.tools', null, h('button.chip', { onclick: () => on.help() }, 'How to drive'), h('button.chip', { onclick: () => on.settings() }, 'Settings')),
    )
    this.showVehicle()
  }

  get route(): RouteConfig {
    return ROUTES.find((r) => r.id === this.save.route)!
  }
  get vehicle(): VehicleSpec {
    return this.looking
  }
  get paint(): Paint {
    return this.trying ?? this.vehicle.paints[this.save.paint[this.vehicle.id] ?? 0]
  }
  /** False for a car you still have to win. */
  get ready(): boolean {
    return ownsCar(this.save.best, this.vehicle)
  }

  /** Puts something you just won in the picture, ready to drive. */
  take({ vehicle, paint }: Prize) {
    this.looking = vehicle
    this.save.vehicle = vehicle.id
    if (paint) this.save.paint[vehicle.id] = vehicle.paints.indexOf(paint)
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
    this.trying = null
    this.drawing++
  }

  private choose(r: RouteConfig) {
    this.save.route = r.id
    this.about.textContent = r.blurb
    this.on.route(r)
    void this.showMap()
  }

  private showRoutes() {
    const { weather, difficulty, blurb } = this.route
    this.about.textContent = blurb
    this.weather.replaceChildren(
      ...WEATHERS.map(([id, name]) =>
        h('label', null, h('input', {
          type: 'radio', name: 'weather', value: id, checked: id === weather,
          onchange: () => {
            // The same kind of route in other weather.
            this.choose(ROUTES.find((r) => r.weather === id && r.difficulty === difficulty)!)
            this.showRoutes()
            this.weather.querySelector<HTMLElement>(':checked')?.focus({ preventScroll: true })
          },
        }), name),
      ),
    )
    this.routes.replaceChildren(
      ...ROUTES.filter((r) => r.weather === weather).map((r) => {
        const best = this.save.best[this.vehicle.id]?.[r.id]
        const medal = best && medalFor(r, best.time)
        return h(
          'label.route', null,
          h('input', {
            type: 'radio', name: 'route', value: r.id, checked: r.id === this.save.route,
            onchange: () => this.choose(r),
          }),
          h('strong', null, r.name),
          h('span.facts', null, h('small', null, `${r.difficulty}, ${r.km.toFixed(1)} km`), h('small', null, h(`i.medal.${medal ?? 'none'}`), best ? h('b', null, clockText(best.time)) : `Gold: ${clockText(r.medals[0], 0)}`, medal ? h('span.unseen', null, ` ${LABEL[medal]}`) : null)),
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
    const i = VEHICLES.indexOf(this.vehicle)
    const next = VEHICLES[(i + by + VEHICLES.length) % VEHICLES.length]
    this.looking = next
    this.trying = null
    if (this.ready) this.save.vehicle = next.id
    this.showVehicle(by)
    // Every car has its own medals.
    this.showRoutes()
    this.on.vehicle(next)
  }

  private showVehicle(focus = 0) {
    const v = this.vehicle
    const { best } = this.save
    const stats = statsOf(v)
    const before = [...this.garage.querySelectorAll<HTMLElement>('.stat i')].map((i) => i.style.getPropertyValue('--v'))
    const bars = STATS.map(([key, name], k) => {
      const bar = h('i', { role: 'meter', 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(stats[key] * 100) })
      bar.style.setProperty('--v', before[k] || '0')
      requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--v', stats[key].toFixed(3))))
      return h('div.stat', null, h('span', null, name), bar)
    })
    const golds = goldsWith(best, v)
    const kind = h('p')
    const describe = () =>
      kind.replaceChildren(
        ...(this.trying
          ? [`Win gold on all ${ROUTES.length} routes, now ${golds}`]
          : [`${v.kind} `, h('span.tally', { title: `Gold on ${golds} of ${ROUTES.length} routes with this car` }, h('i.medal.gold'), h('span', null, `${golds}/${ROUTES.length}`), h('span.unseen', null, ' gold medals'))]),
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
          ...v.paints.map((p, i) => {
            const mine = ownsPaint(best, v, p)
            return h(`label${p.metal ? '.metal' : ''}`, { title: p.name, style: `--c:${p.color}` }, h('input', {
              type: 'radio', name: 'paint', checked: p === this.paint, 'aria-label': mine ? p.name : `${p.name}, not won yet`,
              onchange: () => {
                this.trying = mine ? null : p
                if (mine) this.save.paint[v.id] = i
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
        : h('button.go.locked', { disabled: true }, icon('lock') as unknown as Node, h('b', null, `${goldsInAll(best)} of ${v.golds}`), h('span', null, ' gold medals to unlock')),
    )
    if (focus) (focus < 0 ? prev : next).focus()
  }
}
