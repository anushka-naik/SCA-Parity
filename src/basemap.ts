import L from 'leaflet';

/**
 * The map's base layer. With VITE_GOOGLE_MAPS_API_KEY set, Google Maps is drawn
 * through its official JavaScript API (via GoogleMutant, so pins stay in Leaflet).
 * Without a key, or if Google rejects it, Esri's street map is used (no key needed).
 */
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

const STREETS = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const STREETS_ATTRIBUTION = 'Tiles &copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors';

/** Hides business and transit icons so the clinician pins stay readable. */
const GOOGLE_STYLES = [
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
];

type GoogleWindow = Window & {
  google?: { maps?: { Map?: unknown; importLibrary?: (name: string) => Promise<unknown> } };
  __parityGoogleReady?: () => void;
  gm_authFailure?: () => void;
};

let loading: Promise<void> | null = null;

/** Loads the Google Maps JavaScript API once per page. */
function loadGoogle(key: string): Promise<void> {
  const w = window as GoogleWindow;
  loading ??= new Promise<void>((resolve, reject) => {
    if (w.google?.maps?.Map) return resolve();
    w.__parityGoogleReady = () => resolve();
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=__parityGoogleReady`;
    s.async = true;
    s.onerror = () => reject(new Error('the script did not load'));
    document.head.appendChild(s);
  }).then(async () => {
    // With loading=async the map classes arrive through importLibrary.
    await w.google?.maps?.importLibrary?.('maps');
  });
  return loading;
}

export const usesGoogle = !!GOOGLE_KEY;

export function addBasemap(m: L.Map): void {
  const streets = L.tileLayer(STREETS, { attribution: STREETS_ATTRIBUTION, maxZoom: 19, className: 'map-tiles' }).addTo(m);
  if (!GOOGLE_KEY) return;

  let google: L.Layer | null = null;
  // The map can be torn down before Google finishes loading (React mounts effects twice in development).
  let removed = false;
  m.once('unload', () => (removed = true));
  // Google calls this when the key is invalid or not allowed for this site.
  (window as GoogleWindow).gm_authFailure = () => {
    if (removed) return;
    google?.remove();
    if (!m.hasLayer(streets)) streets.addTo(m);
    console.warn('Google Maps rejected the API key. Showing the street map instead.');
  };
  loadGoogle(GOOGLE_KEY)
    .then(() => import('leaflet.gridlayer.googlemutant'))
    .then(({ default: GoogleMutant }) => {
      if (removed) return;
      // The street map stays underneath until Google's tiles arrive, so nothing flashes.
      const layer = new GoogleMutant({ type: 'roadmap', maxZoom: 19, styles: GOOGLE_STYLES }).addTo(m);
      layer.once('load', () => !removed && m.hasLayer(layer) && streets.remove());
      google = layer;
    })
    .catch((e: Error) => console.warn(`Google Maps unavailable (${e.message}). Showing the street map instead.`));
}
