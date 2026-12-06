// The built-in marker ids Freeboard-SK lets a symbol provider replace with an
// `fsk:<id>` alias (its docs/freeboard/freeboard-symbol-support.md, "Overridable
// id reference"). Offered as suggestions when a user adds an alias to a symbol;
// any well-formed alias is still accepted, so a newer Freeboard id works too.

const AIS = ['active', 'highspeed', 'special', 'passenger', 'cargo', 'tanker', 'other', 'inactive', 'buddy', 'self', 'fishing']
const ATONS = ['port', 'starboard', 'north', 'south', 'east', 'west', 'danger', 'safe', 'special', 'basestation', 'weatherStation', 'aton']

export const FSK_OVERRIDE_GROUPS: readonly { title: string; ids: readonly string[] }[] = [
  {
    title: 'Note and waypoint icons',
    ids: [
      'default', 'waypoint', 'anchorage', 'boatramp', 'bridge', 'business', 'dam', 'dive-site', 'ferry', 'hazard',
      'inlet', 'lock', 'marina', 'dock', 'turning-basin', 'radio-call-point', 'transhipment-dock',
      'notice-to-mariners', 'navigation-structure', 'fuel', 'tunnel', 'waterway-guage'
    ]
  },
  { title: 'Aids to navigation (AIS)', ids: ATONS.flatMap((a) => [`real-${a}`, `virtual-${a}`]) },
  { title: 'AIS vessels', ids: AIS.map((a) => `ais_${a}`) },
  { title: 'Own vessel', ids: ['vessel-self', 'vessel-self-left', 'vessel-self-right'] },
  { title: 'Route markers', ids: ['route-start', 'route-waypoint', 'route-end'] },
  { title: 'Weather', ids: ['windIndicator-arrow', 'oceanCurrentIndicator-arrow', 'tidalCurrentIndicator-arrow'] }
]
