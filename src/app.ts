import { Sound } from './audio/sound'
import { clamp } from './core/math'
import { Autopilot } from './game/autopilot'
import { Board, ONLINE, type Champion, type Outcome } from './game/board'
import { loadGhost, Recorder, storeGhost, type Ghost } from './game/ghost'
import { goldsInAll, wonBetween, type Logbook, type Prize } from './game/medals'
import { COUNTDOWN, Race, RESET_PENALTY, unharmed, type Result } from './game/race'
import { storeSave, type Save } from './game/save'
import { VEHICLES } from './game/vehicles'
import { Input, type Action } from './input/input'
import { initPhysics, STEP } from './physics/physics'
import { loadAssets, loadSky, onLoadProgress } from './render/assets'
import { VIEWS } from './render/cameraRig'
import { CarView, loadCar } from './render/carView'
import { Stage } from './render/stage'
import { showHelp, showPause, showResult, showSettings, VIEW_NAMES, type SettingsEvents } from './ui/dialogs'
import { showBoard } from './ui/board'
import { showUnlocks } from './ui/unlocks'
import { ownTouch } from './ui/dom'
import { Hud } from './ui/hud'
import { FONT, mapFor, Menu } from './ui/menu'
import { EVERY_ROUTE, groupOf, type RouteConfig } from './world/routes'
import { headingOf } from './world/worldgen'
import { worldFor } from './world/worlds'

type Mode = 'loading' | 'menu' | 'race' | 'results'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const LOST = 'The forest did not load completely. Check your connection and reload the page.'
/** Which part of the first load is for things that every route needs. */
const BASICS = 0.55

/** Draws the line on the loading sign, from 0 to 1. */
const progress = (p: number) => {
  const legs = document.querySelectorAll<SVGPathElement>('#loader .leg')
  legs.forEach((l, i) => (l.style.strokeDashoffset = String(1 - clamp(p * legs.length - i, 0, 1))))
}

/** Ties everything together: which screen you are on, and what a button does there. */
export class App {
  readonly stage: Stage
  readonly input = new Input()
  readonly sound = new Sound()
  mode: Mode = 'loading'
  race: Race | null = null
  /** Lets the computer drive, for testing. */
  pilot: Autopilot | null = null
  /** Your best drive with this car on this route, as far as it was written down. */
  private ghost: Ghost | null = null
  /** The number one of the leaderboard with this car on this route, if you want to race against that. */
  private rival: Champion | null = null
  readonly board: Board | null = ONLINE ? new Board() : null
  private recorder: Recorder | null = null
  private readonly menu: Menu
  private readonly hud: Hud
  private readonly veil = document.getElementById('veil')!
  private dialog: HTMLDialogElement | null = null
  private loaded: RouteConfig | null = null
  private loading: Promise<void> | null = null
  /** Another car on its way into the picture. */
  private swapping: Promise<void> | null = null
  private last = 0
  private owed = 0
  private carTurn = 0
  /** Seconds until the game goes on after a pause, so your thumbs can get back to the pedals. */
  private getReady = 0

  constructor(readonly save: Save) {
    this.stage = new Stage(document.getElementById('view') as HTMLCanvasElement, this.save.quality)
    this.stage.rig.view = this.save.view
    this.sound.setVolume(this.save.volume)
    this.hud = new Hud(this.input, { pause: () => this.pause(), reset: () => this.race?.reset() })
    this.menu = new Menu(this.save, {
      route: () => {
        this.sound.click()
        this.keep()
        void this.showRoute().then(() => this.prepareMaps())
      },
      vehicle: () => {
        this.sound.click()
        this.keep()
        this.swapping = this.showCar()
      },
      paint: (paint) => {
        this.sound.click()
        this.keep()
        this.stage.carView?.setPaint(paint)
      },
      drive: () => void this.drive(),
      settings: () => this.show(showSettings(this.save, this.board !== null, this.settings, () => (this.dialog = null))),
      board: this.board ? () => this.show(showBoard(this.board!, this.save, { car: this.menu.vehicle, route: this.menu.route }, () => this.send(), () => (this.dialog = null))) : undefined,
      unlocks: () => this.show(showUnlocks(this.save, this.menu.vehicle, () => (this.dialog = null))),
      help: () => this.show(showHelp(this.input.usesTouch, () => (this.dialog = null))),
    })
    document.getElementById('ui')!.append(this.menu.root, this.hud.root)
    // A thumb that lands beside a button touches the picture behind it.
    ownTouch(this.stage.renderer.domElement)
    this.input.onAction = (a) => this.act(a)
    for (const name of ['pointerdown', 'keydown', 'touchend']) addEventListener(name, () => this.sound.unlock(), { passive: true })
    document.addEventListener('visibilitychange', () => document.hidden && this.pause())
    this.stage.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.fail('The graphics card dropped the game. Reload the page to carry on.')
    })
  }

  /** Shows the menu right away. The forest and the car follow behind it when they are ready. */
  async start() {
    this.mode = 'menu'
    this.stage.rig.showroom = true
    this.sound.setQuiet(true)
    this.menu.show()
    this.placeLoader()
    addEventListener('resize', () => this.placeLoader())
    requestAnimationFrame((t) => {
      this.last = t
      this.loop(t)
    })
    await this.showRoute()
    await this.prepareMaps()
    // Times from when there was no connection.
    this.send()
  }

  /** What every route needs. Only once. */
  private async loadBasics() {
    // Errors show up where the result is used.
    loadSky(this.menu.route.sky.id).catch(() => {})
    loadCar(this.menu.vehicle).catch(() => {})
    onLoadProgress((p) => progress(p * BASICS))
    const [assets] = await Promise.all([loadAssets(this.stage.renderer, this.save.quality === 'low'), initPhysics(), document.fonts.load('800 40px "National Park Variable"'), document.fonts.load('700 20px "National Park Variable"')])
    onLoadProgress(() => {})
    this.stage.assets = assets
    void this.stage.sharpen()
  }

  /** Has the maps next to the chosen one ready before you ask for them. */
  private async prepareMaps() {
    const group = groupOf(this.menu.route)
    for (const r of EVERY_ROUTE) if (groupOf(r) === group && this.mode === 'menu' && groupOf(this.menu.route) === group) await mapFor(r)
  }

  /** Covers everything with a message. Only the first one counts. */
  fail(text: string) {
    if (document.getElementById('boot')) return
    const box = document.createElement('div')
    box.id = 'boot'
    box.setAttribute('role', 'alert')
    box.innerHTML = '<h1>Timberline 4x4</h1><p></p>'
    box.querySelector('p')!.textContent = text
    document.body.append(box)
  }

  // ------------------------------------------------------------------- loading

  private async loadRoute(cfg: RouteConfig, tick: (p: number) => void) {
    await this.stage.loadRoute(cfg, FONT, tick)
    this.loaded = cfg
    await this.putCar()
    this.freshCar()
    tick(0.9)
    await this.stage.warmUp()
    tick(1)
  }

  private async putCar() {
    const spec = this.menu.vehicle
    const turn = ++this.carTurn
    const view = await CarView.create(spec, this.menu.paint)
    // Someone who clicks through quickly only gets the last one.
    if (turn !== this.carTurn) return
    this.stage.setVehicle(spec, view)
    view.lights = this.loaded!.sky.night > 0
    view.setSoil(this.loaded!.weather === 'snow')
    this.sound.setVehicle(spec)
    this.sound.setPlace(this.loaded!)
    this.stage.car!.onImpact = (i) => {
      if (this.mode === 'menu') return
      view.dent(i)
      this.stage.effects!.crash(i.x, i.y, i.z, i.force, i.ground)
      this.stage.rig.bump(i.force)
      if (i.damage > 0.4 || i.force > 3) this.sound.crash(i.force, i.ground)
      if (i.damage > 0.6) {
        this.hud.hit()
        if (i.damage > 4) navigator.vibrate?.(Math.min(200, i.damage * 8))
      }
    }
  }

  private async showCar() {
    await this.loading
    await this.putCar().catch((e) => {
      this.fail(LOST)
      throw e
    })
  }

  /** Swaps the forest behind the menu. Keeps going until it shows the route that is chosen now. */
  private showRoute(): Promise<void> {
    this.loading ??= (async () => {
      const first = this.loaded === null
      const from = first ? BASICS : 0
      progress(0)
      if (first) await this.loadBasics()
      while (this.loaded !== this.menu.route) {
        const cfg = this.menu.route
        this.veil.classList.add('on')
        await Promise.all([first ? null : wait(300), worldFor(cfg)])
        if (cfg !== this.menu.route) continue
        await this.loadRoute(cfg, (p) => progress(from + p * (1 - from)))
      }
      this.veil.classList.remove('on')
    })()
      .catch((e) => {
        this.fail(LOST)
        throw e
      })
      .finally(() => (this.loading = null))
    return this.loading
  }

  // ------------------------------------------------------------------- screens

  private toMenu(prize?: Prize) {
    this.mode = 'menu'
    this.race = this.recorder = null
    this.haunt(null)
    this.getReady = 0
    this.input.enabled = false
    this.hud.hide()
    this.stage.post.fade = 0
    this.stage.rig.showroom = true
    this.sound.setQuiet(true)
    this.freshCar()
    this.stage.showCar()
    if (prize) {
      this.menu.take(prize)
      this.keep()
      if (prize.is === 'night') void this.showRoute().then(() => this.prepareMaps())
      else this.swapping = this.showCar()
    }
    this.menu.show()
    this.placeLoader()
  }

  private haunt(ghost: Ghost | null, rival: Champion | null = null) {
    this.ghost = ghost
    this.rival = rival
    const { save, stage: { carView } } = this
    if (carView) carView.ghost.run = save.ghost === 'off' ? null : save.ghost === 'first' && rival ? rival.ghost : ghost
  }

  /** Asks the leaderboard for its number one, as a ghost or to compare with. That may take a moment, and until then you race against yourself. */
  private async challenge() {
    const { race, board, save } = this
    if (!race || !board || (save.ghost !== 'first' && save.compare !== 'first') || this.rival) return
    const rival = await board.champion(race.car.spec.id, race.world.cfg.id)
    // Meanwhile you can have stopped. And the number one can be you.
    if (!rival || this.race !== race || race.phase === 'finished' || rival.id === board.id) return
    this.haunt(this.ghost, rival)
    this.compare()
    if (save.ghost === 'first') this.hud.meet(rival.name, rival.ghost.time)
  }

  /** Whose times yours are compared with at the controls. */
  private compare() {
    const { race, rival } = this
    const splits = this.save.compare === 'first' && race && rival ? rival.ghost.splits(race.world) : null
    this.hud.compare(splits && { name: rival!.name, splits })
  }

  /** Puts the times of the leaderboard under the clock. Without an answer those from before stay, or the medals. */
  private async chase() {
    const { race, board, hud } = this
    if (!race || !board) return
    const { car: { spec }, world: { cfg } } = race
    hud.chase(board.known(spec.id, cfg.id), board.id)
    const rows = await board.top(spec.id, cfg.id).catch(() => null)
    if (rows && this.race === race) hud.chase(rows, board.id)
  }

  /** Sends what the leaderboard does not have yet, if you joined. */
  private send(...driven: [run?: { car: string; route: string }, tell?: (o: Outcome) => void]) {
    this.board?.sync((car) => this.save.paint[car] ?? 0, ...driven)
  }

  private freshCar() {
    const { stage } = this
    stage.car!.damage = 0
    stage.carView!.repair()
    stage.carView!.dirt = 0.1
    stage.props!.setNext(-1, stage.world!.controls.length)
  }

  private async drive() {
    if (this.mode === 'loading' || !this.menu.ready) return
    this.sound.unlock()
    this.sound.click()
    this.mode = 'loading'
    this.menu.hide()
    this.keep()
    this.placeLoader()
    await this.showRoute()
    await this.swapping
    const map = await mapFor(this.menu.route)
    this.begin(map)
  }

  private begin(map: Awaited<ReturnType<typeof mapFor>>) {
    const { stage, sound, hud, save } = this
    const cfg = this.loaded!
    const { start } = stage.world!
    this.freshCar()
    stage.rig.showroom = false
    stage.placeCar(start.x, start.y + 0.1, start.z, start.heading)
    stage.post.fade = 0
    stage.carView!.lights = cfg.sky.night > 0
    // Not the colour you were only looking at.
    stage.carView!.setPaint(this.menu.paint)
    const { props } = stage
    this.race = new Race(stage.world!, stage.car!, {
      count: (n) => this.count(n),
      control: (i, t) => {
        props!.touch(i + 1, stage.time)
        props!.setNext(i + 1, this.race!.total)
        hud.control(i, t)
        hud.endLesson()
        sound.control()
      },
      missed: (i) => {
        hud.lost = i
        hud.say(i === this.race!.total - 1 ? 'You missed the finish' : `You missed control ${i + 1}`, 'Turn around and drive between the flags.', 3.5, 'slow')
        sound.warn()
      },
      wrecked: () => {
        hud.say('Wrecked', this.race!.next === 0 ? 'Back to the start with a repaired car.' : `Back to control ${this.race!.next} with a repaired car.`, 2.7, 'slow')
        sound.warn()
      },
      moved: (why) => {
        hud.lost = -1
        stage.remember()
        stage.remember()
        const p = stage.car!.body.rotation()
        stage.rig.snap(headingOf(2 * (p.x * p.z + p.w * p.y), 1 - 2 * (p.x * p.x + p.y * p.y)))
        stage.effects!.lift()
        if (why === 'wreck') stage.carView!.repair()
        else hud.say(`+${RESET_PENALTY} seconds`, `${why === 'water' ? 'That was too deep. ' : ''}${cfg.wild ? 'A few metres back.' : 'Back on the trail.'}`, 2)
      },
      finished: (r) => void this.finish(r),
    })
    this.recorder = new Recorder(this.race)
    this.haunt(loadGhost(stage.car!.spec.id, cfg.id))
    props!.setNext(0, this.race.total)
    hud.start(map, save.best[stage.car!.spec.id]?.[cfg.id] ?? null, cfg.sky.night > 0, !save.taught && !this.input.usesTouch)
    void this.challenge()
    void this.chase()
    save.taught = true
    this.keep()
    this.input.enabled = true
    sound.setQuiet(false)
    sound.run()
    this.mode = 'race'
    this.owed = this.getReady = 0
    this.pilot?.reset(0)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  private async finish(r: Result) {
    const cfg = this.loaded!
    const { best, clean } = this.save
    const car = this.race!.car.spec
    const had: Logbook = structuredClone({ best, clean })
    const before = had.best[car.id]?.[cfg.id] ?? null
    if (!before || r.time < before.time) (best[car.id] ??= {})[cfg.id] = { time: r.time, splits: r.splits }
    if (cfg.difficulty === 'Hard' && unharmed(r) && !clean.includes(car.id)) clean.push(car.id)
    this.keep()
    // Best times from before there were ghosts have none, so then any run is better than nothing.
    // The leaderboard is for people: what the computer drives is not written down, except while working on the game.
    const ghost = (!this.pilot || import.meta.env.DEV) && (!this.ghost || r.time < this.ghost.time) ? this.recorder!.finish(r.time, this.save.paint[car.id] ?? 0) : null
    if (ghost) storeGhost(car.id, cfg.id, ghost)
    this.stage.props!.touch(0, this.stage.time)
    this.sound.finish(r.medal !== null)
    this.hud.say('Finish!', '', 1.6, 'quick')
    this.mode = 'results'
    await wait(1700)
    if (this.mode !== 'results') return
    this.hud.hide()
    this.stage.rig.showroom = true
    this.stage.rig.side = 0.75
    const news = { newGold: goldsInAll(this.save) > goldsInAll(had), won: wonBetween(had, this.save) }
    this.show(showResult({ route: cfg, car, result: r, before, log: this.save, board: this.board, ...news }, {
      again: () => this.again(),
      menu: (prize) => this.toMenu(prize),
      send: (tell) => this.send({ car: car.id, route: cfg.id }, tell),
      top: () => void showBoard(this.board!, this.save, { car, route: cfg }, () => this.send()),
    }), true)
  }

  private again() {
    this.dialog = null
    this.mode = 'loading'
    void mapFor(this.loaded!).then((m) => this.begin(m))
  }

  private pause() {
    if (this.mode !== 'race' || this.dialog) return
    this.input.enabled = false
    this.sound.setQuiet(true)
    this.show(
      showPause(this.save, this.board !== null, this.stage.carView!.lights, this.loaded!.wild === true, {
        ...this.settings,
        lights: (on) => {
          this.stage.carView!.lights = on
          this.sound.click()
        },
        resume: () => this.resume(),
        reset: () => {
          this.resume()
          this.race!.reset()
        },
        restart: () => this.again(),
        menu: () => {
          this.dialog = null
          this.toMenu()
        },
      }),
    )
  }

  /** Counts down before the car moves again. The pedals work at once, so you can already hold the gas. */
  private resume() {
    this.dialog = null
    this.input.enabled = true
    // Before the start there is a countdown already, and a wreck gives you time by itself.
    if (this.race!.phase === 'driving') this.getReady = COUNTDOWN
    else this.race!.recount()
    if (this.getReady > 0) this.count(COUNTDOWN)
    else this.sound.setQuiet(false)
  }

  private count(n: number) {
    this.hud.count(n)
    this.sound.count(n)
  }

  private show(d: HTMLDialogElement, fromResult = false) {
    this.dialog = d
    if (fromResult) d.addEventListener('close', () => (this.dialog = null))
  }

  private readonly settings: SettingsEvents = {
    quality: (q) => {
      this.save.quality = q
      this.keep()
      this.stage.setQuality(q)
      void this.stage.sharpen()
    },
    volume: (v) => {
      this.save.volume = v
      this.keep()
      this.sound.setVolume(v)
      this.sound.click()
    },
    view: (v) => {
      this.save.view = this.stage.rig.view = v
      this.keep()
    },
    ghost: (who) => {
      this.save.ghost = who
      this.keep()
      this.sound.click()
      this.haunt(this.ghost, this.rival)
      void this.challenge()
    },
    compare: (who) => {
      this.save.compare = who
      this.keep()
      this.sound.click()
      this.compare()
      void this.challenge()
    },
  }

  private keep() {
    storeSave(this.save)
  }

  private act(a: Action): boolean {
    if (this.dialog) return false
    if (this.mode === 'menu') {
      if (a !== 'pause' || !this.input.usesPad) return false
      void this.drive()
      return true
    }
    if (this.mode !== 'race') return false
    if (a === 'pause') this.pause()
    else if (a === 'reset') this.race!.reset()
    else if (a === 'horn') this.sound.honk()
    else if (a === 'lights') {
      this.stage.carView!.lights = !this.stage.carView!.lights
      this.sound.click()
    } else if (a === 'camera') {
      const v = VIEWS[(VIEWS.indexOf(this.stage.rig.view) + 1) % VIEWS.length]
      this.settings.view(v)
      this.hud.say(`${VIEW_NAMES[v]} camera`, '', 1)
    }
    return true
  }

  // ---------------------------------------------------------------------- loop

  /** Moves the game forward by `dt` seconds, in fixed physics steps. */
  advance(dt: number) {
    const { stage, race } = this
    const { car } = stage
    if (!car) return
    this.owed += dt
    while (this.owed >= STEP) {
      this.owed -= STEP
      const input = this.pilot && this.mode === 'race' ? this.pilot.drive(car) : this.input.controls
      car.step(race ? race.steerable(input) : { drive: 0, steer: 0, handbrake: true })
      race?.step(STEP, input)
      this.recorder?.step()
      stage.remember()
    }
  }

  private loop(now: number) {
    requestAnimationFrame((t) => this.loop(t))
    const dt = clamp((now - this.last) / 1000, 0, 0.1)
    this.last = now
    const { stage, race } = this
    if (!stage.car || !stage.world || this.veil.classList.contains('on')) return
    this.input.poll(dt)
    const asleep = this.mode === 'race' && this.dialog !== null
    if (!asleep && this.getReady > 0) {
      const before = Math.ceil(this.getReady)
      this.getReady = Math.max(0, this.getReady - dt)
      const left = Math.ceil(this.getReady)
      if (left < before) this.count(left)
      if (left === 0) this.sound.setQuiet(false)
    }
    const paused = asleep || this.getReady > 0
    if (!paused) this.advance(dt)

    const { rig } = stage
    if (rig.showroom) this.frameCar()
    const fade = asleep ? 0.7 : race?.phase === 'wrecked' ? 1 : 0
    stage.post.fade += (fade - stage.post.fade) * Math.min(1, dt * 7)
    if (race && !paused) this.weather(dt)
    // On the clock you race against, and as far between two steps as your own car is. After the finish it still comes in.
    if (race) stage.ghostTime = race.phase === 'finished' ? stage.ghostTime + dt : Math.max(0, race.time - STEP + this.owed)
    stage.frame(paused ? 0 : dt, this.owed / STEP, this.input.lookBack && this.mode === 'race')

    const p = stage.car.body.translation()
    const river = Math.max(0, Math.abs(p.z - stage.world.river.z(p.x)) - stage.world.river.halfWidth(p.x))
    this.sound.update(this.mode === 'menu' || paused ? null : stage.car, dt, river, 1)
    if (this.mode !== 'race' || paused) this.sound.idle(dt)
    else this.sound.run()
    if (race && !this.hud.root.hidden) {
      const q = stage.car.body.rotation()
      this.hud.update(race, headingOf(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), stage.carView!.ghost.place)
    }
  }

  /** Mud or slush collects while you drive, and the river washes it off. */
  private weather(dt: number) {
    const { car, carView, world } = this.stage
    const speed = Math.min(20, Math.abs(car!.speed))
    const wet = car!.wheels.some((w) => w.surface === 'water')
    const { weather, wetness } = world!.cfg
    const change = wet ? -speed * 0.05 : speed * (weather === 'snow' ? 0.0008 : 0.0004 + wetness * 0.0011)
    // Rain keeps rinsing the car, and snow falls off by itself after a while.
    carView!.dirt = clamp(carView!.dirt + change * dt, 0.08, weather === 'dry' ? 0.95 : weather === 'rain' ? 0.8 : 0.6)
  }

  /** The part of the screen that is not covered by the menu or the results, in pixels. */
  private freeSpace() {
    const box = (query: string) => document.querySelector(query)?.getBoundingClientRect()
    const upright = innerWidth <= innerHeight
    const free = { left: 0, right: innerWidth, top: 0, bottom: innerHeight }
    if (this.mode === 'menu') {
      const tools = box('.tools')!
      const card = box('.garage')!
      if (upright) {
        // The strip above the card. On the shortest phones that is next to nothing, so there the car stands behind the buttons.
        free.bottom = card.top + this.menu.root.scrollTop
        free.top = Math.min(tools.bottom - 6, free.bottom - 60)
      } else {
        free.left = box('.sheet')!.right
        free.bottom = card.top
        free.top = tools.bottom / 2
      }
    } else {
      // Beside the results, unless they take up nearly the whole width.
      const edge = box('.result')?.left ?? 0
      if (!upright && edge > innerWidth * 0.25) free.right = edge
    }
    return free
  }

  private frameCar() {
    const { left, right, top, bottom } = this.freeSpace()
    this.stage.rig.free = { left: left / innerWidth, right: right / innerWidth, top: top / innerHeight, bottom: bottom / innerHeight }
  }

  /** Puts the loading sign where the car is going to stand. */
  private placeLoader() {
    const { left, right, top, bottom } = this.freeSpace()
    const { style, classList } = document.getElementById('loader')!
    classList.toggle('small', this.mode === 'menu')
    // On the very shortest phones there is only room behind the buttons.
    classList.toggle('none', this.mode === 'menu' && bottom - top < 70)
    style.setProperty('--left', `${left}px`)
    style.setProperty('--right', `${innerWidth - right}px`)
    style.setProperty('--top', `${top}px`)
    style.setProperty('--bottom', `${innerHeight - bottom}px`)
  }

  /** Vehicle by id, for the test tools. */
  static vehicles = VEHICLES
}
