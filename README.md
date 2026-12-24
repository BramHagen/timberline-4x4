# Timberline 4x4

Drive a 4x4 through the forest from control to control, and bring it home in one piece.

**[Play it in your browser](https://bramhagen.github.io/timberline-4x4/)**

![The Warden on the Morning loop](docs/drive.jpg)

![The same car on White ridge, in the snow](docs/snow.jpg)

![Deep woods, an Extreme route: no trail, find your own way](docs/extreme.jpg)

It is the big brother of [driving-car](https://github.com/BramHagen/driving-car): the same idea, built again from scratch.

## The game

- **Twelve routes.** Four dry, four in the rain and four in the snow, from easy to extreme. Every route crosses the river twice.
- **Extreme has no trail.** Not in the forest and not on the map, which shows only the controls. You pick your own way between the trees, and there is always more than one. On the map green is thick forest, yellow is open ground and light blue is water shallow enough to drive through.
- **Weather you can feel.** Rain makes the trail slippery and snow even more so. You need more room to stop, and too much speed carries you into the trees.

  | | Easy | Medium | Hard | Extreme |
  | --- | --- | --- | --- | --- |
  | Dry | Morning loop | Ridge run | Last light | Deep woods |
  | Rain | Drizzle loop | Muddy hollow | Night rain | High water |
  | Snow | First snow | White ridge | Blizzard | Whiteout |

- **Four vehicles.** The Warden is an all-rounder, the Meridian is fast but fragile, and the Drover is heavy and tough. The Kestrel, a light rally buggy, has to be won. The bars on their cards are checked against the driving physics by a test.
- **Controls in order.** Drive between the flags. The purple arrow and the map show where the next one is.
- **Damage adds up.** A nudge costs nothing and a tree at speed costs a lot. At 100% the car is a wreck: you start again from the last control while the clock keeps running.
- **Medals and best times, per vehicle.** After your first finish, every control tells you how far ahead or behind you are, compared with your own best run or with the number one of the Top 100. You choose under Settings. Times are kept in your own browser.
- **Top 100.** Every route has a leaderboard per vehicle, with one time per person and the colour they drove in. Joining takes a nickname and nothing else, and you can leave again whenever you like. While you drive, the clock shows the time of the number one, then of number two, and so on. After the last one it shows the next medal.
- **Race a ghost.** Your best run with a vehicle, or the number one of the Top 100, drives along as a see-through car that you cannot hit. You choose under Settings or in the pause menu.
- **Things to win.** The Unlocks button in the menu (a present on a phone) shows them all and how far you are:

  | What | How |
  | --- | --- |
  | The Kestrel | Six gold medals, in any vehicles |
  | Night versions of the dry routes | Gold on all four dry routes, in any vehicles |
  | Matt black paint | A Hard route without a scratch with that vehicle |
  | Camouflage paint | Finish every Extreme route with that vehicle |
  | Gold paint | Gold on all twelve routes with that vehicle |
  | Platinum paint | Platinum on all twelve routes with that vehicle. You see it once you have the gold one |
  | Diamond paint | Diamond on all twelve routes with that vehicle. You see it once you have the platinum one |
  | A platinum medal | A time under gold. You see it once you have gold |
  | A diamond medal | A time under platinum. You see it once you have platinum |
  | A hidden vehicle | A medal on every Extreme route, in any vehicles |

## Controls

| Key | What it does |
| --- | --- |
| W S or ↑ ↓ | Gas, brake and reverse |
| A D or ← → | Steer |
| Space | Handbrake |
| R | Back on the trail (on Extreme: a few metres back), adds 5 seconds |
| C | Change camera |
| L | Headlights |
| B | Look back |
| H | Horn |
| Esc or P | Pause |

A gamepad works too, and phones get buttons on the screen. The pause menu has the headlights, camera, sound and picture quality, and counts down before you drive on. If driving is not smooth, choose a lower picture quality under Settings.

## Run it yourself

```sh
npm install
npm run dev      # play at http://localhost:5173
npm test         # rules, physics, routes, sound
npm run build    # puts the finished site in dist/
```

`dist/` is a plain static site with relative links, so you can put it in any folder on any web server.

The Top 100 needs a small server, which runs for free at Cloudflare: see [server/README.md](server/README.md). Everything else works without it.

## How it is made

| Folder | What is in it |
| --- | --- |
| `src/world` | Makes the terrain, trail, river and forest from a seed |
| `src/physics` | The car: suspension, tyres, gearbox and damage, on top of [Rapier](https://rapier.rs) |
| `src/render` | Everything you see, with [three.js](https://threejs.org) |
| `src/game` | Rules, vehicles, saved times, and the autopilot the tests drive with |
| `src/audio` | All sound, made in the browser without audio files |
| `src/ui` | Menu, maps and the display while driving |
| `server` | The leaderboard, with its cheat checks |
| `tools` | Scripts that build the vehicle models and textures, and test the game in Chrome |

The vehicles are modelled by script in Blender: `BLENDER=/path/to/blender sh tools/vehicles/build.sh`.

## Credits

The code is under the [MIT licence](LICENSE).

- Ground, bark, plants, rocks, logs and skies are made from assets by [Poly Haven](https://polyhaven.com), all CC0.
- The font is [National Park](https://nationalparktypeface.com), under the SIL Open Font License.
- The vehicles are original designs and not based on any real model.
