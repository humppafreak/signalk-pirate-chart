# Pirate Charts

Turn your cruising ground into an old treasure map. Pirate Charts draws a chart
of any area you choose in the style of a pirate's map: parchment, hand-inked
coastlines, calligraphic names, palms and compass roses.
The coastline is real, so your boat shows in the right place on it, and your
guests can follow where you are and where you're going.

**Decorative only. Not for navigation.**

## Using it

1. Install **Pirate Charts** from the Signal K App Store. It's enabled
   automatically.
2. Open it from the server's **Webapps** page (you need to sign in as an
   administrator to create charts).
3. Press **New pirate chart**, give it a name and choose the zoom range. Then
   pick the area as squares of the grid drawn on the map: click a square to
   add or remove it, or press **Select area** and drag a rectangle to add many
   at once (**Clear all** starts over). The area can be any shape, so you can
   follow a coastline or a chain of islands. The meter shows how big the
   download is; one chart can use up to 3,000 map tiles, so for a big area
   lower the top zoom, pick fewer squares, or make several charts.
4. Press **Create chart**. The plugin downloads the map data and draws the
   chart, which takes a few minutes on a Raspberry Pi.
5. In Freeboard-SK, open the chart list and switch on your pirate chart.

**Edit** changes a chart's name, zoom range or area: add or remove squares as
when you made it. Only map data the chart doesn't
already have is downloaded, the part you had looks the same, and the old chart
stays on screen until the new one is ready.

**Re-roll** redraws the chart with its palms and compass roses in new places,
without downloading anything again. Pirate ships and sea
monsters come from the fantasy symbols below, so they sit on your real AIS
targets and waypoints instead of being painted into the chart.

## Fantasy symbols (optional)

Pirate Charts can also make Freeboard-SK's markers piratey. Every symbol is off
by default. Turn them on in the web app's **Configuration** page (open Pirate
Charts from the Webapps page and press **Configuration**). The page shows each symbol at the size
Freeboard-SK draws it, with its own switch, and **Select all** / **Clear all**
for each group. The **i** button under a symbol opens a **Scale** slider: 50 is
the normal size, 100 doubles it, 0 halves it.

- **Fantasy route, waypoint and vessel symbols**: a Jolly Roger at the start of
  a route, a big red X at the end, a pointing hand along each leg, your own
  boat as the captain's ship, a dagger for plain waypoints and an old anchor
  for anchorages. It also adds pirate symbols (treasure chest, skull and
  crossbones, sea serpent, kraken, shipwreck and more) to Freeboard-SK's
  waypoint and note icon pickers.
- **AIS targets as pirate ships**: every AIS target becomes a ship chosen
  by its vessel type: sloops, treasure galleons, merchant fluyts, rum barges,
  whalers, navy men-o'-war, oared galleys, and a kraken for "other". Ships with
  no recent report become ghost ships. Moored targets stay as dots.

Things to know:

- These change Freeboard-SK's markers **on every chart and for every user of
  your server**, not just while a pirate chart is showing.
- Reload Freeboard-SK after saving a change.
- If you turn a picker symbol off, waypoints and notes you gave that icon show
  Freeboard-SK's default marker until you turn it back on.
- If another plugin (such as Symbol Manager) also replaces one of these markers,
  Freeboard-SK uses whichever it loads first.

## Notes

- Zooms 5 to 14 are supported. Above the top zoom, your chartplotter enlarges
  the last level.
- Your charts are stored on your Signal K server and work offline once drawn.
- A rendering setting (number of CPU threads to use) is on the same
  Configuration page, below the symbols.

## Data and credits

Map data © [OpenMapTiles](https://www.openmaptiles.org/) ©
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright), served
by [OpenFreeMap](https://openfreemap.org). Fonts: IM FELL by Igino Marini (SIL
Open Font License, see `assets/fonts/OFL.txt`).

## License

Apache-2.0
