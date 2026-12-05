// World map where the user drags a rectangle; it snaps outward to the tile grid
// at snapZoom (shared/grid.ts), with the grid drawn and a live tile budget.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MAX_SOURCE_TILES,
  MAX_ZOOM,
  MIN_ZOOM,
  planFromRect,
  rectInside,
  snapZoomFor,
  tileXToLon,
  tileYToLat,
  lonToTileX,
  latToTileY,
  type ChartPlan,
  type LonLatRect
} from '../../src/shared/grid'

const DEFAULT_MIN = 9
const DEFAULT_MAX = 13
const MAX_GRID_LINES = 160

export interface SelectorResult {
  name: string
  plan: ChartPlan
}

/** An existing chart to edit: the selector opens on it, filled in. */
export interface SelectorStart {
  name: string
  minzoom: number
  maxzoom: number
  bounds: [number, number, number, number]
}

export function openSelector(
  host: HTMLElement,
  onSubmit: (r: SelectorResult) => Promise<void>,
  onClose: () => void,
  editing?: SelectorStart
): void {
  host.innerHTML = `
    <section class="selector">
      <div class="toolbar">
        <label>Name <input id="sel-name" maxlength="60" placeholder="e.g. Florida Keys" /></label>
        <label>From zoom <select id="sel-min"></select></label>
        <label>to <select id="sel-max"></select></label>
        <button id="sel-draw" class="primary">Draw area</button>
      </div>
      <div id="sel-map"></div>
      <p id="sel-hint" class="hint">Pan and zoom to your cruising ground, press <b>Draw area</b>, then drag a rectangle.</p>
      <div id="sel-budget" class="budget" hidden>
        <div class="bar"><div id="sel-bar"></div></div>
        <p id="sel-budget-text"></p>
      </div>
      <p class="hint" id="sel-cover"></p>
      <div class="actions">
        <button id="sel-cancel">Cancel</button>
        <button id="sel-create" class="primary" disabled>${editing ? 'Save changes' : 'Create chart'}</button>
      </div>
      <p id="sel-error" class="error" hidden></p>
    </section>`

  const $ = <T extends HTMLElement>(id: string) => host.querySelector<T>('#' + id)!
  const minSel = $<HTMLSelectElement>('sel-min')
  const maxSel = $<HTMLSelectElement>('sel-max')
  const [firstMin, firstMax] = editing ? [editing.minzoom, editing.maxzoom] : [DEFAULT_MIN, DEFAULT_MAX]
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    minSel.add(new Option(String(z), String(z), z === firstMin, z === firstMin))
    maxSel.add(new Option(String(z), String(z), z === firstMax, z === firstMax))
  }
  if (editing) $<HTMLInputElement>('sel-name').value = editing.name

  const map = L.map($('sel-map'), { minZoom: 2, maxBounds: [[-85, -180], [85, 180]], maxBoundsViscosity: 1, worldCopyJump: false }).setView([25, -80], 4)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    noWrap: true,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map)

  const grid = L.layerGroup().addTo(map)
  let drawn: LonLatRect | undefined = editing ? rectInside(editing.bounds) : undefined
  let snappedLayer: L.Rectangle | undefined
  let dragLayer: L.Rectangle | undefined
  let plan: ChartPlan | undefined

  const zooms = (): [number, number] => {
    let min = Number(minSel.value)
    let max = Number(maxSel.value)
    if (min > max) [min, max] = [max, min]
    return [min, max]
  }

  let drawing = false
  const hint = (): void => {
    $('sel-hint').textContent = drawing
      ? 'Drag a rectangle over the area you want.'
      : drawn
        ? `The red rectangle is your chart, snapped to the grid. Draw again to change it${editing ? ' (the dashed outline is its current area)' : ''}.`
        : 'Pan and zoom to your cruising ground, press Draw area, then drag a rectangle.'
  }

  const drawGrid = (): void => {
    grid.clearLayers()
    hint()
    const sz = snapZoomFor(...zooms())
    const b = map.getBounds()
    const west = Math.max(-180, b.getWest()), east = Math.min(180, b.getEast())
    const north = Math.min(85, b.getNorth()), south = Math.max(-85, b.getSouth())
    const x0 = Math.floor(lonToTileX(west, sz)), x1 = Math.ceil(lonToTileX(east, sz))
    const y0 = Math.floor(latToTileY(north, sz)), y1 = Math.ceil(latToTileY(south, sz))
    if (x1 - x0 + y1 - y0 > MAX_GRID_LINES) {
      $('sel-hint').textContent = `Zoom the map in to see the snapping grid (zoom ${sz} tiles).`
      return
    }
    const style = { color: '#7a4f22', weight: 1, opacity: 0.45, interactive: false }
    for (let x = x0; x <= x1; x++) L.polyline([[tileYToLat(y0, sz), tileXToLon(x, sz)], [tileYToLat(y1, sz), tileXToLon(x, sz)]], style).addTo(grid)
    for (let y = y0; y <= y1; y++) L.polyline([[tileYToLat(y, sz), tileXToLon(x0, sz)], [tileYToLat(y, sz), tileXToLon(x1, sz)]], style).addTo(grid)
  }

  const refresh = (): void => {
    drawGrid()
    const name = $<HTMLInputElement>('sel-name').value.trim()
    if (!drawn) {
      $<HTMLButtonElement>('sel-create').disabled = true
      return
    }
    const [min, max] = zooms()
    plan = planFromRect(drawn, min, max)
    const [w, s, e, n] = plan.bounds
    const bounds = L.latLngBounds([s, w], [n, e])
    if (snappedLayer) snappedLayer.setBounds(bounds)
    else snappedLayer = L.rectangle(bounds, { color: '#a11d12', weight: 2, fillOpacity: 0.12, interactive: false }).addTo(map)
    const pct = Math.min(100, (plan.sourceTotal / MAX_SOURCE_TILES) * 100)
    $('sel-budget').hidden = false
    $('sel-bar').style.width = `${pct}%`
    $('sel-bar').className = plan.withinBudget ? '' : 'over'
    $('sel-budget-text').textContent = plan.withinBudget
      ? `${plan.sourceTotal.toLocaleString()} of ${MAX_SOURCE_TILES.toLocaleString()} source tiles · ${plan.renderTotal.toLocaleString()} tiles to draw`
      : `${plan.sourceTotal.toLocaleString()} source tiles: over the ${MAX_SOURCE_TILES.toLocaleString()} limit. Lower the top zoom, shrink the area, or split it into several charts.`
    $('sel-cover').textContent =
      plan.snapZoom > plan.minzoom
        ? `Zooms ${plan.snapZoom}–${plan.maxzoom} cover exactly the red rectangle; zooms ${plan.minzoom}–${plan.snapZoom - 1} also show some of its surroundings.`
        : `Every zoom covers exactly the red rectangle.`
    $<HTMLButtonElement>('sel-create').disabled = !plan.withinBudget || !name
  }

  // Rectangle drawing with pointer events (mouse and touch).
  let start: L.LatLng | undefined
  const mapEl = $('sel-map')
  const toLatLng = (ev: PointerEvent): L.LatLng => map.mouseEventToLatLng(ev as unknown as MouseEvent)
  $('sel-draw').addEventListener('click', () => {
    drawing = true
    map.dragging.disable()
    mapEl.classList.add('drawing')
    hint()
  })
  mapEl.addEventListener('pointerdown', (ev) => {
    if (!drawing) return
    start = toLatLng(ev)
    mapEl.setPointerCapture(ev.pointerId)
  })
  mapEl.addEventListener('pointermove', (ev) => {
    if (!drawing || !start) return
    const b = L.latLngBounds(start, toLatLng(ev))
    if (dragLayer) dragLayer.setBounds(b)
    else dragLayer = L.rectangle(b, { color: '#3a2412', weight: 1, dashArray: '4 4', fill: false, interactive: false }).addTo(map)
  })
  mapEl.addEventListener('pointerup', (ev) => {
    if (!drawing || !start) return
    const end = toLatLng(ev)
    drawing = false
    map.dragging.enable()
    mapEl.classList.remove('drawing')
    const clampLon = (v: number) => Math.max(-180, Math.min(180, v))
    const r: LonLatRect = {
      west: clampLon(Math.min(start.lng, end.lng)),
      east: clampLon(Math.max(start.lng, end.lng)),
      south: Math.min(start.lat, end.lat),
      north: Math.max(start.lat, end.lat)
    }
    start = undefined
    if (r.east - r.west < 1e-6 || r.north - r.south < 1e-6) return hint()
    drawn = r
    refresh()
  })

  map.on('moveend zoomend', drawGrid)
  minSel.addEventListener('change', refresh)
  maxSel.addEventListener('change', refresh)
  $('sel-name').addEventListener('input', refresh)
  $('sel-cancel').addEventListener('click', () => {
    map.remove()
    onClose()
  })
  $('sel-create').addEventListener('click', async () => {
    if (!plan) return
    const btn = $<HTMLButtonElement>('sel-create')
    btn.disabled = true
    $('sel-error').hidden = true
    try {
      await onSubmit({ name: $<HTMLInputElement>('sel-name').value.trim(), plan })
      map.remove()
      onClose()
    } catch (e) {
      $('sel-error').textContent = (e as Error).message
      $('sel-error').hidden = false
      btn.disabled = false
    }
  })
  if (editing) {
    const [w, s, e, n] = editing.bounds
    // The chart's current area stays outlined while a new one is drawn.
    L.rectangle([[s, w], [n, e]], { color: '#3a2412', weight: 1.5, dashArray: '6 4', fill: false, interactive: false }).addTo(map)
    map.fitBounds([[s, w], [n, e]], { padding: [30, 30] })
    refresh()
  } else drawGrid()
}
