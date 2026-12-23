import { PEOPLE, type Board, type BoardError, type Outcome, type Row } from '../game/board'
import { knownCars, medalFor, MEDALS, ownsRoute } from '../game/medals'
import { clockText } from '../game/race'
import type { Save } from '../game/save'
import { VEHICLES, type VehicleSpec } from '../game/vehicles'
import { EVERY_ROUTE, groupOf, GROUPS, type RouteConfig } from '../world/routes'
import { h, open } from './dom'

const WRONG: Record<string, string> = {
  taken: 'Someone else has that name. Try another one.',
  'bad name': 'Use 2 to 16 letters or numbers.',
  'too fast': 'That is a lot of names. Try again in a minute.',
}
const SILENT = 'The leaderboard does not answer. Try again later.'

/** Asks for your nickname. `no` is there when you can say no. */
const nameForm = (board: Board, title: string, button: string, done: () => void, no?: () => void) => {
  const field = h<HTMLInputElement>('input.name', { type: 'text', maxLength: 16, placeholder: 'Nickname', 'aria-label': 'Nickname', autocomplete: 'off', autocapitalize: 'words', spellcheck: false, enterKeyHint: 'done', value: board.name ?? '' })
  const note = h('p.note.hint', { role: 'status' }, 'Everyone can see this name. No account, no email address.')
  const send = h<HTMLButtonElement>('button.button', { type: 'submit' }, button)
  const form = h('form.join', {
    onsubmit: async (e: Event) => {
      e.preventDefault()
      if (send.disabled) return
      send.disabled = true
      try {
        await board.join(field.value)
        done()
      } catch (e) {
        note.className = 'note'
        note.textContent = WRONG[(e as BoardError).code] ?? SILENT
        send.disabled = false
        field.focus()
      }
    },
  }, h('p', null, h('strong', null, title)), field, send, note, no ? h('button.link', { type: 'button', onclick: no, style: 'justify-self:start' }, 'No thanks') : null)
  return form
}

/** What the leaderboard has to say about the run you just drove. */
export const boardLine = (board: Board, car: VehicleSpec, on: { send(tell: (o: Outcome) => void): void; top(): void }) => {
  const box = h('div.online', { 'aria-live': 'polite' })
  const say = (text: string) => box.replaceChildren(h('p.me', null, h('strong', null, text), h('button.link', { onclick: on.top }, `See the Top ${PEOPLE}`)))
  const report = () => {
    // Stays like this when you were faster before: then there is nothing to send.
    say(`On the leaderboard as ${board.name}`)
    on.send((o) => say(o === 'later' ? 'No connection. Your time is sent later.' : o === 'refused' ? 'The leaderboard did not accept this run.' : o.place === null ? `Not fast enough for the Top ${PEOPLE} yet` : `Number ${o.place} with the ${car.name}`))
  }
  if (board.name) report()
  else if (!board.mayAsk) say('You are not on the leaderboard')
  else
    box.append(nameForm(board, `Put your times in the Top ${PEOPLE}?`, 'Join', report, () => {
      board.decline()
      say('You are not on the leaderboard')
    }))
  return box
}

const rowOf = (row: Row, i: number, route: RouteConfig, car: VehicleSpec, mine: boolean) => {
  const paint = car.paints[row.paint] ?? car.paints[0]
  const medal = medalFor(route, row.time)
  return h(
    `li${mine ? '.mine' : ''}`, mine ? { 'aria-current': 'true' } : null,
    h('b.place', null, String(i + 1)), h(`i.swatch${paint.finish ? `.${paint.finish}` : ''}`, { style: `--c:${paint.color}`, title: paint.name, role: 'img', 'aria-label': `${paint.name} paint` }),
    h('span.who-is', null, row.name), h(`i.medal.${medal ?? 'none'}`, { title: medal ? MEDALS[medal] : 'No medal', role: 'img', 'aria-label': medal ? MEDALS[medal] : 'No medal' }), h('b', null, clockText(row.time)),
  )
}

/** The hundred fastest with one car on one route. `joined` is called when you join from here. */
export const showBoard = (board: Board, save: Save, at: { car: VehicleSpec; route: RouteConfig }, joined: () => void, closed?: () => void) => {
  let { car, route } = at
  let turn = 0
  const list = h('ol.top', { 'aria-live': 'polite', 'aria-busy': 'true' })
  const you = h('div')

  const showYou = (rows: Row[] | null) => {
    if (!board.name) {
      you.replaceChildren(nameForm(board, 'Join with a nickname', 'Join', () => {
        joined()
        // What you drove before goes along, and that takes a moment.
        showYou(null)
        setTimeout(() => void load(), 1500)
      }))
      return
    }
    const place = rows ? rows.findIndex((r) => r.id === board.id) + 1 : 0
    const change = () => {
      const leave = h('button.link', {
        type: 'button', style: 'justify-self:start',
        onclick: async () => {
          if (leave.textContent !== SURE) return void (leave.textContent = SURE)
          await board.leave().then(() => load(), () => (leave.textContent = SILENT))
        },
      }, 'Take me off the leaderboard')
      const form = nameForm(board, 'Change your nickname', 'Save', () => void load())
      form.append(leave)
      you.replaceChildren(form)
      form.querySelector('input')!.focus()
    }
    you.replaceChildren(h('p.me', null, h('span', null, 'You are ', h('strong', null, board.name), rows ? (place ? `, number ${place} here.` : '. You have no time on this one yet.') : '.'), h('button.link', { onclick: change }, 'Change')))
  }

  const load = async () => {
    const mine = ++turn
    list.classList.add('old')
    list.ariaBusy = 'true'
    let rows: Row[] | null = null
    try {
      rows = await board.top(car.id, route.id)
    } catch {
      /* shown below */
    }
    if (mine !== turn) return
    list.classList.remove('old')
    list.ariaBusy = 'false'
    showYou(rows)
    list.replaceChildren(...(rows?.length ? rows.map((r, i) => rowOf(r, i, route, car, r.id === board.id)) : [h('li.empty', null, rows ? `Nobody has a time here yet. Drive ${route.name} with the ${car.name} and be the first.` : SILENT)]))
  }

  // Only what you have won. The rest is a surprise.
  const routes = h<HTMLSelectElement>('select', {
    'aria-label': 'Route',
    onchange: () => {
      route = EVERY_ROUTE.find((r) => r.id === routes.value)!
      void load()
    },
  }, ...GROUPS.map(([id, name]) => {
    const own = EVERY_ROUTE.filter((r) => groupOf(r) === id && (ownsRoute(save, r) || r === route))
    return own.length ? h('optgroup', { label: name }, ...own.map((r) => h('option', { value: r.id, selected: r === route }, r.name))) : null
  }))
  const cars = h<HTMLSelectElement>('select', {
    'aria-label': 'Car',
    onchange: () => {
      car = VEHICLES.find((v) => v.id === cars.value)!
      void load()
    },
  }, ...knownCars(save).map((v) => h('option', { value: v.id, selected: v === car }, v.name)))

  const d: HTMLDialogElement = h<HTMLDialogElement>(
    'dialog.board', { 'aria-label': `Top ${PEOPLE}` }, h('h2', null, `Top ${PEOPLE}`),
    h('div.which', null, routes, cars), you, list,
    h('div.stack', null, h('button.button', { onclick: () => d.close(), autofocus: true }, 'Close')),
  )
  open(d, closed)
  void load()
  return d
}
const SURE = 'Sure? All your times go. Tap again.'
