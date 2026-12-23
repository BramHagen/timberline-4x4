import { Autopilot } from '../../src/game/autopilot'
import { Recorder } from '../../src/game/ghost'
import { Race } from '../../src/game/race'
import { VEHICLES, type VehicleSpec } from '../../src/game/vehicles'
import { PhysicsWorld, STEP } from '../../src/physics/physics'
import { Vehicle } from '../../src/physics/vehicle'
import type { World } from '../../src/world/worldgen'

export interface Drive {
  time: number
  data: Int16Array
  /** The recording as the game sends it. */
  ghost: string
}

/** Lets the computer drive a whole route. `each` can cheat before every step. */
export const drive = (w: World, car: string, pace: number, spec: Partial<VehicleSpec> = {}, each: (v: Vehicle, race: Race) => void = () => {}): Drive => {
  const phys = new PhysicsWorld(w)
  const v = new Vehicle({ ...VEHICLES.find((s) => s.id === car)!, ...spec }, phys)
  const race = new Race(w, v)
  const recorder = new Recorder(race)
  const pilot = new Autopilot(w, pace)
  v.place(w.start.x, w.start.y + 0.1, w.start.z, w.start.heading)
  while (race.phase !== 'finished' && race.time < 400) {
    each(v, race)
    const input = pilot.drive(v)
    v.step(race.steerable(input))
    race.step(STEP, input)
    recorder.step()
    if (race.hint) race.reset()
  }
  phys.free()
  if (race.phase !== 'finished') throw new Error(`the ${car} did not finish`)
  const ghost = recorder.finish(race.time)!
  return { time: race.time, data: ghost.data, ghost: ghost.toText() }
}
