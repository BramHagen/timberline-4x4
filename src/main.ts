import '@fontsource-variable/national-park/wght.css'
import './ui/style.css'
import { App } from './app'
import { Autopilot } from './game/autopilot'

const boot = async () => {
  let app: App
  try {
    app = new App()
  } catch {
    document.getElementById('boot')!.querySelector('svg')?.remove()
    document.getElementById('boot-text')!.textContent = 'This browser cannot draw the game: it needs WebGL 2. Try a recent version of Chrome, Edge, Firefox or Safari, with hardware acceleration switched on.'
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
    console.error(e)
    app.fail('The forest did not load completely. Check your connection and reload the page.')
  }
}
void boot()
