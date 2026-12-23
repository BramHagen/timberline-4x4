import { App } from './app'
import { Autopilot } from './game/autopilot'
import type { Save } from './game/save'

export const start = async (save: Save) => {
  let app: App
  try {
    app = new App(save)
  } catch {
    document.querySelector('#loader svg')?.remove()
    document.querySelector('#loader p')!.textContent = 'This browser cannot draw the game: it needs WebGL 2. Try a recent version of Chrome, Edge, Firefox or Safari, with hardware acceleration switched on.'
    return
  }
  if (new URLSearchParams(location.search).has('dev')) {
    // Hooks for the scripts in /tools.
    Object.assign(window, {
      app, stage: app.stage,
      autopilot: (pace = 0.8) => (app.pilot = new Autopilot(app.stage.world!, pace)),
      skip: (s: number) => { for (let t = 0; t < s; t += 0.5) app.advance(0.5) },
    })
  }
  try {
    await app.start()
    ;(window as unknown as { ready: boolean }).ready = true
  } catch (e) {
    // The game shows the message itself.
    console.error(e)
  }
}
