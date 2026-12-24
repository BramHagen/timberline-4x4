import { clamp } from '../core/math'
import { clockText, gapText, type Race } from '../game/race'
import type { Row } from '../game/board'
import { goalsFor, type Best } from '../game/medals'
import { targetText } from '../game/target'
import type { Input } from '../input/input'
import { h, icon, ownTouch, setText } from './dom'
import { MAP, trailPath, type RouteMap } from './map'

const SVG = 'http://www.w3.org/2000/svg'

interface Spot {
  x: number
  z: number
}

/** Everything on screen while driving. */
export class Hud {
  readonly root: HTMLElement
  private readonly time = h('b')
  private readonly target = h('span')
  private readonly dial = h('div.dial')
  private readonly arrow = document.createElementNS(SVG, 'svg')
  private readonly goal = h('b')
  private readonly distance = h('span')
  private readonly speed = h('b')
  private readonly gear = h('span.gear')
  private readonly hurt = h('b')
  private readonly bar = h('i')
  private readonly dash: HTMLElement
  private readonly counter = h('div.count', { 'aria-live': 'assertive' })
  private readonly message = h('div.say.off', { role: 'status' })
  private readonly lesson: HTMLElement
  /** Touch screens get this button at the moment it is useful, instead of a small one that is always there. */
  private readonly rescue: HTMLElement
  /** The control you drove past without going through it. */
  lost = -1
  private readonly mini = h<HTMLCanvasElement>('canvas')
  private map: RouteMap | null = null
  private course: Path2D | null = null
  private best: Best | null = null
  /** Times to beat, the fastest first. */
  private goals: ReturnType<typeof goalsFor> = []
  /** Everyone on the leaderboard with this car on this route, and which of them is you. */
  private rows: Row[] = []
  private me: string | undefined
  /** Somebody else to compare your times with, instead of your own best run. */
  private other: { name: string; splits: number[] } | null = null
  private quietAt = 0
  private hinting = false
  private skip = 0
  private wild = false
  /** What it says just after the start. */
  private greeting: [string, string] | null = null
  private readonly rescueText = h('b')
  private readonly lessonText = h('span')

  constructor(
    private readonly input: Input,
    on: { pause(): void; reset(): void },
  ) {
    this.arrow.setAttribute('viewBox', '0 0 24 24')
    this.arrow.setAttribute('aria-hidden', 'true')
    this.arrow.innerHTML = '<path d="M12 1l8.5 20L12 16.5 3.5 21z"/>'
    this.dial.append(this.arrow)
    this.dash = h('div.card.dash', null, h('div.speed', null, this.speed, h('span', null, 'km/h', this.gear)), h('div.hurt', null, h('span', null, 'Damage'), this.hurt), h('div.bar', null, this.bar))
    this.lesson = h(
      'div.card.lesson', null,
      ...([[['W', 'S'], 'gas and brake'], [['A', 'D'], 'steer'], [['Space'], 'handbrake'], [['R'], ''], [['C'], 'camera']] as [string[], string][]).map(([keys, what]) =>
        h('span', null, ...keys.map((k) => h('kbd', null, k)), what ? ` ${what}` : this.lessonText),
      ),
    )
    const hold = (cls: string, key: keyof Input['touch'], label: string, content: Node | string) => {
      const b = h(`button.${cls}`, { 'aria-label': label }, content)
      const set = (v: boolean) => (e: Event) => {
        e.preventDefault()
        this.input.touch[key] = v
        b.classList.toggle('down', v)
      }
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId)
        set(true)(e)
      })
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(name, set(false))
      b.addEventListener('contextmenu', (e) => e.preventDefault())
      ownTouch(b)
      return b
    }
    this.rescue = h('button.rescue', { hidden: true, onclick: on.reset }, icon('reset'), this.rescueText, h('span', null, '+5 s'))
    this.root = h(
      'div.hud', { hidden: true },
      h('div.card.clock', null, this.time, this.target),
      h('div.card.goal', null, this.dial, h('div', null, this.goal, this.distance)),
      h('div.card.mini', { role: 'img', 'aria-label': 'Map around the car' }, this.mini),
      this.dash,
      this.counter,
      h('div.news', null, this.rescue, this.message),
      this.lesson,
      h('div.corner', null, h('button.again', { 'aria-label': 'Back on the trail', title: 'Back on the trail (R)', onclick: on.reset }, icon('reset')), h('button', { 'aria-label': 'Pause', title: 'Pause (Esc)', onclick: on.pause }, icon('pause'))),
      h(
        'div.pads', null,
        h('div', null, hold('left', 'left', 'Steer left', icon('left')), hold('right', 'right', 'Steer right', icon('right'))),
        h('div', null, hold('stop', 'brake', 'Brake and reverse', 'Brake'), hold('gas', 'gas', 'Gas', 'Gas')),
      ),
    )
  }

  start(map: RouteMap, best: Best | null, dusk: boolean, teach: boolean) {
    this.map = map
    this.best = best
    this.goals = goalsFor(map.world.cfg, best)
    this.rows = []
    this.other = null
    this.root.classList.toggle('dusk', dusk)
    this.lesson.hidden = !teach
    this.wild = map.world.cfg.wild === true
    this.greeting = this.wild ? ['Find your own way', this.input.usesTouch ? 'There is no trail.' : 'There is no trail. The arrow points straight to the control.'] : null
    const back = this.wild ? 'a few metres back' : 'back on the trail'
    setText(this.lessonText, ` ${back}`)
    setText(this.rescueText, back[0].toUpperCase() + back.slice(1))
    const again = this.root.querySelector<HTMLElement>('.again')!
    again.title = `${this.rescueText.textContent} (R)`
    again.setAttribute('aria-label', this.rescueText.textContent!)
    this.message.classList.add('off')
    this.quietAt = 0
    this.hinting = false
    this.lost = -1
    this.rescue.hidden = true
    this.root.hidden = false
    this.counter.textContent = ''
    this.course = this.wild ? new Path2D() : trailPath(map.world, map.x, map.y, 0, map.world.trail.n)
  }

  hide() {
    this.root.hidden = true
    Object.assign(this.input.touch, { left: false, right: false, gas: false, brake: false })
  }

  /** Tells whose ghost this is, as soon as the race is on. */
  meet(name: string, time: number) {
    this.greeting = [`Racing ${name}`, `who drove ${clockText(time)}`]
  }

  /** The times to beat, under the clock. Without them the medals stand there. */
  chase(rows: Row[], me: string | undefined) {
    this.rows = rows
    this.me = me
  }

  /** Whose times yours are compared with at the controls. Nobody means your own best run. */
  compare(other: { name: string; splits: number[] } | null) {
    this.other = other
  }

  endLesson() {
    this.lesson.hidden = true
  }

  count(n: number) {
    this.counter.classList.remove('pop')
    void this.counter.offsetWidth
    this.counter.textContent = n > 0 ? String(n) : 'Go!'
    this.counter.classList.add('pop')
  }

  say(title: string, more = '', seconds = 2.2, tone: '' | 'quick' | 'slow' = '') {
    this.message.className = `say ${tone}`
    this.message.replaceChildren(h('b', null, title), ...(more ? [h('span', null, more)] : []))
    this.quietAt = performance.now() + seconds * 1000
    this.hinting = false
  }

  /** A control was reached: shows the time, and how that compares with your best run or that of somebody else. */
  control(index: number, time: number) {
    const { other, best, input: { usesTouch } } = this
    const splits = (other ?? best)?.splits
    const gap = splits ? time - splits[index] : null
    if (gap === null) this.say(`Control ${index + 1}`, clockText(time), 1.8)
    else this.say(gapText(gap), `Control ${index + 1}${usesTouch ? (other ? ` vs ${other.name}` : '') : `, compared with ${other?.name ?? 'your best'}`}`, 2, gap <= 0 ? 'quick' : 'slow')
  }

  hit() {
    this.dash.classList.remove('hit')
    void this.dash.offsetWidth
    this.dash.classList.add('hit')
  }

  update(race: Race, heading: number, ghost: Spot | null) {
    const { car, world } = race
    const touch = this.input.usesTouch
    this.root.classList.toggle('touch', touch)
    setText(this.time, clockText(race.time))
    setText(this.target, targetText(race.time, this.rows, this.me, this.goals, touch))

    const p = car.body.translation()
    const c = world.controls[race.next]
    const home = race.next === race.total - 1
    const away = Math.hypot(c.x - p.x, c.z - p.z)
    const turn = Math.atan2(c.x - p.x, c.z - p.z) - heading
    this.arrow.style.transform = `rotate(${(-turn * 180) / Math.PI}deg)`
    this.dial.classList.toggle('home', home)
    const metres = `${away < 100 ? Math.round(away) : Math.round(away / 10) * 10} m`
    const place = `${race.next + 1} of ${race.total - 1}`
    // A phone has room for one big word here, and while driving that is the distance.
    setText(this.goal, touch ? metres : home ? 'Finish' : `Control ${place}`)
    setText(this.distance, !touch ? metres : home ? 'Finish' : place)

    setText(this.speed, String(Math.round(Math.abs(car.speed) * 3.6)))
    setText(this.gear, car.speed < -0.8 ? ', reverse' : `, gear ${car.gear}`)
    setText(this.hurt, `${Math.min(100, Math.round(car.damage))}%`)
    this.bar.style.transform = `scaleX(${clamp(car.damage / 100, 0, 1)})`
    this.dash.classList.toggle('bad', car.damage >= 60)

    const now = performance.now()
    if (this.greeting && race.time > 1.1) {
      this.say(...this.greeting, 3.5)
      this.greeting = null
    }
    this.rescue.hidden = !touch || race.phase !== 'driving' || !(race.hint || this.lost === race.next)
    if (race.hint && !touch && !this.hinting && now > this.quietAt) {
      const how = this.input.usesPad ? 'Press Y' : 'Press R'
      this.say(race.hint === 'flipped' ? 'Upside down?' : 'Stuck?', `${how} to go ${this.wild ? 'a few metres back' : 'back on the trail'}. That adds 5 seconds.`, 60)
      this.hinting = true
    } else if ((this.hinting && (touch || !race.hint)) || (this.quietAt && now > this.quietAt)) {
      this.message.classList.add('off')
      this.quietAt = 0
      this.hinting = false
    }
    if (this.skip++ % 2 === 0) this.drawMini(race, heading, p, ghost)
  }

  /** The same printed map, turned so that up is where you are going. */
  private drawMini(race: Race, heading: number, { x: wx, z: wz }: Spot, ghost: Spot | null) {
    const { map, mini } = this
    if (!map || !this.course) return
    const size = Math.round(mini.clientWidth * Math.min(2, devicePixelRatio))
    if (!size) return
    if (mini.width !== size) mini.width = mini.height = size
    // Without the graphics chip, which is busy with the forest. For a picture this small that is no work.
    const g = mini.getContext('2d', { willReadFrequently: true })!
    // Without a trail you have to look further ahead.
    const metres = this.wild ? 300 : 210
    const zoom = size / (metres * map.scale)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = MAP.forest
    g.fillRect(0, 0, size, size)
    g.translate(size / 2, size * 0.66)
    g.rotate(heading)
    g.scale(zoom, zoom)
    g.translate(-map.x(wx), -map.y(wz))
    g.drawImage(map.base, 0, 0)
    const px = size / 230 / zoom
    g.strokeStyle = g.fillStyle = MAP.course
    g.lineWidth = 4.5 * px
    g.stroke(this.course)
    const ring = this.wild ? 15 : 11
    race.world.controls.forEach((c, i) => {
      if (i < race.next) return
      g.beginPath()
      g.arc(map.x(c.x), map.y(c.z), ring * px, 0, 7)
      g.lineWidth = 3.5 * px
      if (i === race.next) {
        g.fillStyle = '#ffffff'
        g.fill()
        g.lineWidth = 6 * px
      }
      g.stroke()
    })
    if (ghost) {
      g.beginPath()
      g.arc(map.x(ghost.x), map.y(ghost.z), 7 * px, 0, 7)
      g.fillStyle = '#ffffff'
      g.strokeStyle = MAP.ink
      g.lineWidth = 3 * px
      g.fill()
      g.stroke()
    }
    g.setTransform(1, 0, 0, 1, size / 2, size * 0.66)
    const u = size / 230
    g.beginPath()
    for (const [x, y] of [[0, -15], [10, 11], [0, 5], [-10, 11]]) g.lineTo(x * u, y * u)
    g.closePath()
    g.fillStyle = MAP.ink
    g.strokeStyle = '#fff'
    g.lineWidth = 3 * u
    g.stroke()
    g.fill()
  }
}
