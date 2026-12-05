import './style.css'
import type { ChartSet } from '../../src/shared/types'
import { ApiError, chartSetAction, createChartSet, deleteChartSet, listChartSets, loginStatus, updateChartSet } from './api'
import { openSelector } from './selector'
import { openSettings } from './settings'

const POLL_MS = 2000
const app = document.getElementById('app')!
let isAdmin = false
let pollTimer: number | undefined

const STATE_TEXT: Record<ChartSet['state'], string> = {
  queued: 'Waiting',
  downloading: 'Downloading map data',
  rendering: 'Drawing the chart',
  ready: 'Ready',
  error: 'Failed',
  cancelled: 'Cancelled'
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function card(cs: ChartSet): string {
  const busy = cs.state === 'queued' || cs.state === 'downloading' || cs.state === 'rendering'
  const pct = cs.progress.total ? Math.floor((cs.progress.done / cs.progress.total) * 100) : 0
  const [w, s, e, n] = cs.bounds
  const btn = (action: string, label: string, cls = '') => `<button data-act="${action}" data-id="${esc(cs.id)}" class="${cls}">${label}</button>`
  const buttons = !isAdmin
    ? ''
    : [
        busy ? '' : btn('edit', 'Edit'),
        cs.state === 'ready' ? btn('reroll', 'Re-roll') : '',
        busy ? btn('cancel', 'Cancel') : '',
        cs.state === 'error' || cs.state === 'cancelled' ? btn('retry', 'Retry') : '',
        btn('delete', 'Delete', 'danger')
      ].join('')
  return `<article class="card">
    <h2>${esc(cs.name)}</h2>
    <p class="meta">Zoom ${cs.minzoom}–${cs.maxzoom} · ${s.toFixed(2)}° to ${n.toFixed(2)}°, ${w.toFixed(2)}° to ${e.toFixed(2)}°</p>
    <p class="state state-${cs.state}">${STATE_TEXT[cs.state]}${busy && cs.progress.total ? ` · ${cs.progress.done.toLocaleString()} / ${cs.progress.total.toLocaleString()}` : ''}${cs.hasChart && cs.state !== 'ready' ? ' · the previous chart is still shown' : ''}</p>
    ${busy ? `<div class="bar"><div style="width:${pct}%"></div></div>` : ''}
    ${cs.error ? `<p class="error">${esc(cs.error)}</p>` : ''}
    <div class="actions">${buttons}</div>
  </article>`
}

async function showList(): Promise<void> {
  window.clearTimeout(pollTimer)
  let sets: ChartSet[]
  try {
    sets = await listChartSets()
  } catch (e) {
    const msg = e instanceof ApiError && (e.status === 401 || e.status === 403)
      ? 'Please <a href="/admin/#/login">sign in</a> to see your pirate charts.'
      : esc((e as Error).message)
    app.innerHTML = `<p class="error">${msg}</p>`
    return
  }
  app.innerHTML = `
    ${isAdmin ? '<div class="actions top"><button id="new" class="primary">New pirate chart</button><button id="settings">Configuration</button></div>' : ''}
    ${sets.length ? sets.map(card).join('') : '<p class="empty">No pirate charts yet. Make one, then pick it in your chartplotter’s chart list.</p>'}
    <p class="credit">Map data © OpenMapTiles © OpenStreetMap contributors, via OpenFreeMap.</p>`
  document.getElementById('new')?.addEventListener('click', () => {
    window.clearTimeout(pollTimer)
    openSelector(app, async ({ name, plan }) => void (await createChartSet(name, plan.minzoom, plan.maxzoom, plan.blocks)), () => void showList())
  })
  document.getElementById('settings')?.addEventListener('click', () => void showSettings())
  for (const b of app.querySelectorAll<HTMLButtonElement>('button[data-act]')) {
    b.addEventListener('click', async () => {
      const id = b.dataset.id!
      const act = b.dataset.act!
      const cs = sets.find((s) => s.id === id)
      if (act === 'edit' && cs) {
        window.clearTimeout(pollTimer)
        openSelector(
          app,
          async ({ name, plan }) => void (await updateChartSet(id, name, plan.minzoom, plan.maxzoom, plan.blocks)),
          () => void showList(),
          { name: cs.name, minzoom: cs.minzoom, maxzoom: cs.maxzoom, blocks: cs.blocks, bounds: cs.bounds }
        )
        return
      }
      try {
        if (act === 'delete') {
          if (!confirm('Delete this pirate chart and its downloaded data?')) return
          await deleteChartSet(id)
        } else await chartSetAction(id, act as 'reroll' | 'retry' | 'cancel')
      } catch (e) {
        alert((e as Error).message)
      }
      void showList()
    })
  }
  if (sets.some((s) => ['queued', 'downloading', 'rendering'].includes(s.state))) pollTimer = window.setTimeout(() => void showList(), POLL_MS)
}

// The Configuration page has its own URL, so a reload stays on it.
const SETTINGS_HASH = '#settings'

async function showSettings(): Promise<void> {
  window.clearTimeout(pollTimer)
  if (location.hash !== SETTINGS_HASH) history.replaceState(null, '', SETTINGS_HASH)
  await openSettings(app, () => {
    history.replaceState(null, '', location.pathname + location.search)
    void showList()
  })
}

async function main(): Promise<void> {
  const st = await loginStatus()
  // With security off there is no login status (or authentication is not required): treat as admin.
  isAdmin = !st || st.authenticationRequired === false || st.userLevel === 'admin'
  if (isAdmin && location.hash === SETTINGS_HASH) await showSettings()
  else await showList()
}

void main()
