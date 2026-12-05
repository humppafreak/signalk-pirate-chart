// The plugin's Plotter Extensions manifest: the Pirate Mode widget for
// Freeboard-SK and other hosts. The widget page is part of the web app build,
// so the server's public web app mount serves it.

export const WIDGET_URL = '/signalk-pirate-chart/pirate-mode.html'

export function plotterManifest(version: string): Record<string, unknown> {
  return {
    name: 'Pirate Charts',
    description: 'Pirate Mode: one tap shows your pirate chart and turns on the fantasy symbols; another puts it all away.',
    version,
    apiVersion: '1',
    requires: ['widgets', 'charts'],
    optional: ['display'],
    widgets: [{ id: 'pirate-mode', title: 'Pirate Mode', type: 'iframe', url: WIDGET_URL, size: '1x1' }]
  }
}
