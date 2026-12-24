# Tools

Not needed to play or build the game.

- `vehicles/`: Blender scripts that model the vehicles. Run `build.sh`.
- `assets/`: turn Poly Haven downloads into the textures in `public/`.
- `play.mjs`: plays the whole game in Chrome with the autopilot and photographs every screen.
- `phone.mjs`: pictures of every screen at real phone sizes, and checks that nothing on the driving screen overlaps and that quick double taps only steer.
- `tour.mjs`: dents, mud, the ford, the bridge, all cameras and quality levels.
- `listen.mjs`: records what the game plays, every sound on its own track, so you can measure it. Run one at a time.
- `weather.mjs`: drives several routes in one browser, chosen through the menu, and takes pictures.
- `loading.mjs`: how long it takes before you see the menu, the map and the car, on a first and a second visit.
- `fits.mjs`: checks the menu at many window sizes. With `LOCKED=car`, `night` or `paint` it looks at one you still have to win.
- `prizes.mjs`: wins the car and the gold paint (a mirror, see `MIRROR` in `src/render/carView.ts`), and checks that you cannot drive with them before that.
- `unlocks.mjs`: the same for the night routes, platinum, the diamond medal, the hidden car and the other paints, and checks the ghost car.
- `times.mjs`: checks the times of the leaderboard under the clock and at the controls. Plays the leaderboard itself.
- `leaderboard.mjs`: plays the Top 100 as two people. Needs `npm run dev` in `/server`.
- `menu.mjs`: pictures of the start screen for every route.
- `shot.mjs`: pictures at chosen moments. `perf.mjs`: what every part of the scene costs per frame.

The browser scripts need a running server and Chrome: `node tools/play.mjs http://localhost:5173/ out/play`.

The game listens to them when you add `?dev` to the address.
