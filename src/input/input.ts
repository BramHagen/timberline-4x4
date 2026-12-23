import { clamp } from '../core/math'
import type { Controls } from '../physics/vehicle'

export type Action = 'reset' | 'camera' | 'lights' | 'pause' | 'horn'

const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'brake' | 'back'> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'brake', KeyB: 'back',
}
const ACTIONS: Record<string, Action> = { KeyR: 'reset', KeyC: 'camera', KeyL: 'lights', Escape: 'pause', KeyP: 'pause', KeyH: 'horn' }
const PAD: Record<number, Action> = { 3: 'reset', 2: 'camera', 1: 'lights', 9: 'pause', 10: 'horn' }

/** Keyboard, gamepad and touch, combined into one set of controls. */
export class Input {
  readonly controls: Controls = { drive: 0, steer: 0, handbrake: false }
  lookBack = false
  enabled = false
  /** Returns true when the action did something. */
  onAction: (a: Action) => boolean = () => false
  /** Set by the on-screen buttons. */
  readonly touch = { left: false, right: false, gas: false, brake: false }
  /** Shows the buttons on the screen. Follows whatever you used last. */
  usesTouch = matchMedia('(pointer: coarse)').matches
  usesPad = false
  private readonly down = new Set<string>()
  private readonly padDown = new Set<number>()
  private steer = 0

  constructor() {
    addEventListener('keydown', (e) => {
      // Someone who types a name is not driving.
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('.name, select')) return
      const action = ACTIONS[e.code]
      // Without this, the Escape that opens the pause screen would close it again right away.
      if (action && !e.repeat && this.onAction(action)) e.preventDefault()
      if (!KEYS[e.code]) return
      if (this.enabled) e.preventDefault()
      this.usesTouch = false
      this.down.add(KEYS[e.code])
    })
    addEventListener('keyup', (e) => KEYS[e.code] && this.down.delete(KEYS[e.code]))
    addEventListener('blur', () => this.down.clear())
    addEventListener('touchstart', () => (this.usesTouch = true), { passive: true })
  }

  /** Call once per frame. */
  poll(dt: number) {
    const has = (k: string) => this.down.has(k)
    const t = this.touch
    const wanted = (has('left') || t.left ? 1 : 0) - (has('right') || t.right ? 1 : 0)
    // Keys are on or off, so ease the wheel in and let it spring back.
    const rate = wanted === 0 ? 7 : Math.sign(wanted) !== Math.sign(this.steer) && this.steer !== 0 ? 9 : 3.6
    this.steer += clamp(wanted - this.steer, -rate * dt, rate * dt)
    let steer = this.steer
    let drive = (has('up') || t.gas ? 1 : 0) - (has('down') || t.brake ? 1 : 0)
    let handbrake = has('brake')
    this.lookBack = has('back')

    const pad = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard')
    if (pad) {
      const x = pad.axes[0]
      const stick = Math.abs(x) > 0.1 ? ((Math.abs(x) - 0.1) / 0.9) ** 1.5 * Math.sign(x) : 0
      const pull = pad.buttons[7].value - pad.buttons[6].value
      if (Math.abs(stick) > 0.02 || Math.abs(pull) > 0.03) this.usesPad = true
      if (stick) steer = -stick
      if (Math.abs(pull) > 0.03) drive = pull
      handbrake ||= pad.buttons[0].pressed
      this.lookBack ||= pad.buttons[5].pressed
      pad.buttons.forEach((b, i) => {
        if (b.pressed && !this.padDown.has(i) && PAD[i]) this.onAction(PAD[i])
        if (b.pressed) this.padDown.add(i)
        else this.padDown.delete(i)
      })
    }
    Object.assign(this.controls, this.enabled ? { drive, steer, handbrake } : { drive: 0, steer: 0, handbrake: true })
  }
}
