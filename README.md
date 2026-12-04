# Pirate Charts

Turn your cruising ground into an old treasure map. Pirate Charts draws a chart
of any area you choose in the style of a pirate's map: parchment, hand-inked
coastlines, calligraphic names, sea serpents, pirate ships and compass roses.
The coastline is real, so your boat shows in the right place on it, and your
guests can follow where you are and where you're going.

**Decorative only. Not for navigation.**

## Using it

1. Install **Pirate Charts** from the Signal K App Store. It's enabled
   automatically.
2. Open it from the server's **Webapps** page (you need to sign in as an
   administrator to create charts).
3. Press **New pirate chart**, give it a name, choose the zoom range, press
   **Draw area** and drag a rectangle over the area you want. The rectangle
   snaps to the tile grid. The meter shows how big the download is; one chart
   can use up to 3,000 map tiles, so for a big area lower the top zoom or make
   several charts.
4. Press **Create chart**. The plugin downloads the map data and draws the
   chart, which takes a few minutes on a Raspberry Pi.
5. In Freeboard-SK, open the chart list and switch on your pirate chart.

**Re-roll monsters** redraws the chart with the sea serpents and ships in new
places, without downloading anything again.

## Notes

- Zooms 5 to 14 are supported. Above the top zoom, your chartplotter enlarges
  the last level.
- Your charts are stored on your Signal K server and work offline once drawn.
- A rendering setting (number of CPU threads to use) is in the plugin's
  configuration.

## Data and credits

Map data © [OpenMapTiles](https://www.openmaptiles.org/) ©
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright), served
by [OpenFreeMap](https://openfreemap.org). Fonts: IM FELL by Igino Marini (SIL
Open Font License, see `assets/fonts/OFL.txt`).

## License

Apache-2.0
