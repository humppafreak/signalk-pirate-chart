// Settings page: the same options as the server's Plugin Config screen, saved
// to the same place, so either can be used.
import { MAX_RENDER_WORKERS, SETTING_TEXT, type PluginSettings } from '../../src/shared/settings'
import { getSettings, saveSettings } from './api'

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const toggle = (key: 'fantasySymbols' | 'aisPirateShips', on: boolean): string => `
  <label class="setting">
    <input type="checkbox" id="set-${key}" ${on ? 'checked' : ''} />
    <span><strong>${esc(SETTING_TEXT[key].title)}</strong><br /><span class="hint">${esc(SETTING_TEXT[key].description)}</span></span>
  </label>`

export async function openSettings(root: HTMLElement, done: () => void): Promise<void> {
  let current: PluginSettings
  try {
    current = await getSettings()
  } catch (e) {
    root.innerHTML = `<p class="error">${esc((e as Error).message)}</p><div class="actions"><button id="set-back">Back</button></div>`
    document.getElementById('set-back')!.addEventListener('click', done)
    return
  }
  root.innerHTML = `
    <article class="card settings">
      <h2>Settings</h2>
      <h3>Fantasy symbols for Freeboard-SK</h3>
      ${toggle('fantasySymbols', current.fantasySymbols)}
      ${toggle('aisPirateShips', current.aisPirateShips)}
      <h3>Chart drawing</h3>
      <label class="setting">
        <input type="number" id="set-renderWorkers" min="0" max="${MAX_RENDER_WORKERS}" step="1" value="${current.renderWorkers}" />
        <span><strong>${esc(SETTING_TEXT.renderWorkers.title)}</strong><br /><span class="hint">${esc(SETTING_TEXT.renderWorkers.description)}</span></span>
      </label>
      <p class="hint">These are the same settings as the plugin’s entry under Server → Plugin Config. Changes apply at once.</p>
      <p id="set-msg" class="hint" role="status"></p>
      <div class="actions">
        <button id="set-save" class="primary">Save</button>
        <button id="set-back">Back</button>
      </div>
    </article>`
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const msg = $<HTMLParagraphElement>('set-msg')
  $('set-back').addEventListener('click', done)
  $('set-save').addEventListener('click', async () => {
    const next: PluginSettings = {
      fantasySymbols: $<HTMLInputElement>('set-fantasySymbols').checked,
      aisPirateShips: $<HTMLInputElement>('set-aisPirateShips').checked,
      renderWorkers: Number($<HTMLInputElement>('set-renderWorkers').value)
    }
    const symbolsChanged = next.fantasySymbols !== current.fantasySymbols || next.aisPirateShips !== current.aisPirateShips
    msg.className = 'hint'
    msg.textContent = 'Saving…'
    try {
      current = await saveSettings(next)
      msg.textContent = symbolsChanged ? 'Saved. Reload Freeboard-SK to see the symbol change.' : 'Saved.'
    } catch (e) {
      msg.className = 'error'
      msg.textContent = (e as Error).message
    }
  })
}
