import { hash } from '../shared/network.ts';

/**
 * Approximate map positions, computed offline so no patient ZIP leaves the
 * browser for geocoding. Exact ZIPs for the samples, ZIP3 areas for the
 * supported states, and a regional fallback by the first digit for the rest.
 */
type LatLng = [number, number];

const EXACT: Record<string, LatLng> = {
  '10025': [40.7986, -73.9667],
  '94110': [37.7486, -122.4155],
  '21218': [39.3296, -76.6016],
};

const ZIP3: [string[], LatLng][] = [
  [['100', '101', '102'], [40.776, -73.971]],
  [['103'], [40.58, -74.15]],
  [['104'], [40.85, -73.88]],
  [['112'], [40.65, -73.95]],
  [['111', '113', '114', '116'], [40.72, -73.82]],
  [['110', '115', '117', '118', '119'], [40.76, -73.5]],
  [['105', '106', '107', '108', '109'], [41.03, -73.76]],
  [['120', '121', '122', '123', '124', '125', '126', '127', '128', '129'], [42.65, -73.76]],
  [['130', '131', '132', '133', '134', '135', '136', '137', '138', '139'], [43.05, -76.15]],
  [['140', '141', '142', '143', '144', '145', '146', '147', '148', '149'], [42.89, -78.2]],
  [['900', '901', '902', '903', '904', '905', '906', '907', '908'], [34.05, -118.25]],
  [['910', '911', '912', '913', '914', '915', '916', '917', '918'], [34.15, -118.13]],
  [['919', '920', '921'], [32.72, -117.16]],
  [['940', '941'], [37.77, -122.42]],
  [['944', '945', '946', '947', '948'], [37.8, -122.27]],
  [['950', '951'], [37.34, -121.89]],
  [['956', '957', '958'], [38.58, -121.49]],
  [['206', '207'], [38.95, -76.9]],
  [['208', '209'], [39.0, -77.07]],
  [['210', '211', '212', '214'], [39.29, -76.61]],
  [['600', '601', '602', '603', '604', '605'], [42.0, -87.9]],
  [['606', '607', '608'], [41.88, -87.63]],
  [['390', '391', '392'], [32.3, -90.18]],
  [['394', '395'], [30.4, -88.9]],
];

const REGION: LatLng[] = [
  [42.36, -71.06], [40.75, -73.98], [38.9, -77.03], [33.75, -84.39], [39.96, -83.0],
  [44.98, -93.27], [41.88, -87.63], [32.78, -96.8], [39.74, -104.99], [34.05, -118.25],
];

export function zipCenter(zip: string): { at: LatLng; exact: boolean } {
  if (EXACT[zip]) return { at: EXACT[zip], exact: true };
  const area = ZIP3.find(([list]) => list.includes(zip.slice(0, 3)));
  if (area) return { at: area[1], exact: false };
  const d = Number(zip[0]);
  return { at: REGION[Number.isFinite(d) ? d : 1], exact: false };
}

/**
 * Places a listing at its listed distance from the ZIP center on a stable
 * bearing. Sandbox listings are fictional, so the bearing carries no meaning.
 */
export function placeAt(center: LatLng, seed: string, miles: number): LatLng {
  const bearing = ((hash(seed) % 3600) / 3600) * 2 * Math.PI;
  const dLat = (miles / 69) * Math.cos(bearing);
  const dLng = (miles / (69 * Math.cos((center[0] * Math.PI) / 180))) * Math.sin(bearing);
  return [center[0] + dLat, center[1] + dLng];
}
