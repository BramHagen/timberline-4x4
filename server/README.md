# The leaderboard

A small [Cloudflare Worker](https://developers.cloudflare.com/workers/) with a [D1](https://developers.cloudflare.com/d1/) database. Both fit in the free plan, and at its limits they stop until the next day instead of sending a bill.

There is a board for every vehicle on every route. It keeps the hundred fastest people with one time each, and the recordings of the first ten. The number one is the ghost you can race against.

## What it knows about people

A nickname, their times, the colour of the car and the recordings. There are no accounts. The browser makes up a secret that proves you are you, and the server only keeps a fingerprint of it. Internet addresses are counted for a minute against flooding, and not written down. "Take me off the leaderboard" removes everything.

## Cheating

The game runs in the browser of the player, so everything it sends can be made up. That is why the server wants the recording of the whole drive, ten places per second, and goes through it (`src/check.ts`):

- it begins at the start, passes every control in order, and ends at the finish at the time that was sent;
- no jumps, except back after a wreck or for the five seconds of a reset;
- no more power than the engine has, and no more grip than the tyres have in this weather;
- not through trees, through the ground or through the air;
- not a copy of somebody else's run.

The limits were measured on 143 drives by the computer, some of them full of crashes, and none of those is refused. 30% more engine power is. A car with a little more grip than it should have still gets through, so have a look at the number one now and then. Refused runs are in the logs of the Worker in the Cloudflare dashboard, with the reason.

## Put it online

```sh
npm install                                        # here and in the folder above
npm run login                                      # opens the browser
npx wrangler d1 create timberline-4x4 --location weur   # put the database_id it shows in wrangler.jsonc
npm run deploy
```

Then put the address it shows in `src/game/board.ts`, and the address of your copy of the game under `ORIGINS` in `wrangler.jsonc`.

**After every change to the routes, the vehicles or the physics: `npm run deploy` again.** The server has its own summary of every route, and would refuse honest runs on a changed one.

## Look after it

`npm run people` shows who is on it. `npm run people -- remove "Name"` takes somebody's times away, and `bar` also refuses new ones. The rest is at the top of `tools/people.mjs`.

## Work on it

```sh
npm run courses    # once, and after changes to the routes
npm test
npm run dev        # the game in development mode uses this one, with its own empty database
```
