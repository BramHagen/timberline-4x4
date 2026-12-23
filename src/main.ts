import '@fontsource-variable/national-park/wght.css'
import './ui/style.css'
import { fetchEarly } from './core/files'
import { loadSave } from './game/save'
import { assetFiles } from './render/files'
import { EVERY_ROUTE } from './world/routes'
import { worldFor } from './world/worlds'

// This file is small on purpose. It starts everything that takes time, and only then fetches the game itself.
const save = loadSave(matchMedia('(pointer: coarse)').matches)
const route = EVERY_ROUTE.find((r) => r.id === save.route)!
void worldFor(route)
fetchEarly([`models/${save.vehicle}.glb`, `sky/${route.sky.id}.jpg`, ...assetFiles(save.quality === 'low')])
void import('./start').then(({ start }) => start(save), () => {
  document.querySelector('#loader p')!.textContent = 'The game did not load. Check your connection and reload the page.'
})
