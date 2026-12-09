import { equivalent, get as getProjection } from 'ol/proj';
import { getMapTileUrlTemplate, getVectorTileUrlTemplate, parseTileMatrixSet } from 'ol/source/ogcTileUtil';

const STANDARD_PIXEL_SIZE = 0.00028;
const MAP_MEDIA_TYPES = ['image/png', 'image/webp'];
const VECTOR_MEDIA_TYPES =['application/vnd.mapbox-vector-tile', 'application/geo+json', 'application/json'];

const tileMatrixSets = new Map();

/** Fetches a URL as JSON with an Accept header, or throws. */
export function fetchOgcJson(url) {
  return fetch(url, { headers: { Accept: 'application/json' } }).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
}

/** Returns the OL projection of an OGC CRS value (a URI, an EPSG code, or an object with a uri), or null. */
export function ogcProjection(crs) {
  const value = typeof crs === 'string' ? crs : crs?.uri;
  if (!value) return null;
  const known = getProjection(value);
  if (known) return known;
  const m = value.match(/EPSG\/\d+\/(\d+)$/i) || value.match(/^EPSG:+(\d+)$/i) || value.match(/EPSG::(\d+)$/i);
  return m ? getProjection(`EPSG:${m[1]}`) : null;
}

/** True when two OL projections are the same CRS. */
export function sameProjection(a, b) {
  return !!a && !!b && equivalent(a, b);
}

/** Returns the absolute URL of the tile matrix set of a tileset document, or null. */
export function tileMatrixSetHref(tileSet, baseUrl) {
  const link = (tileSet?.links || []).find((l) => /tiling-scheme$/i.test(l.rel || ''));
  const uri = /^https?:/i.test(tileSet?.tileMatrixSetURI || '') ? tileSet.tileMatrixSetURI : null;
  const href = link?.href || tileSet?.tileMatrixSetDefinition || uri;
  if (!href) return null;
  try {
    return new URL(href, baseUrl).href;
  } catch {
    return null;
  }
}

/** Returns a tile matrix set with crs and cellSize filled from supportedCRS and scaleDenominator. */
export function normalizeTileMatrixSet(tms) {
  const crs = tms?.crs ?? tms?.supportedCRS;
  const projection = ogcProjection(crs);
  const metersPerUnit = projection?.getMetersPerUnit() || 1;
  const tileMatrices = (tms?.tileMatrices || []).map((m) => (
    m.cellSize ? m : { ...m, cellSize: (m.scaleDenominator * STANDARD_PIXEL_SIZE) / metersPerUnit }
  ));
  return { projection, tileMatrixSet: { ...tms, crs, tileMatrices } };
}

/** Reads a tile matrix set once per URL, normalized. */
export function readTileMatrixSet(url, fetchJson = fetchOgcJson) {
  if (!tileMatrixSets.has(url)) {
    const pending = fetchJson(url).then(normalizeTileMatrixSet);
    pending.catch(() => tileMatrixSets.delete(url));
    tileMatrixSets.set(url, pending);
  }
  return tileMatrixSets.get(url);
}

/** Returns the tile matrix set of a tileset document, inline or linked, normalized. */
export function tileSetMatrixSet(tileSet, baseUrl, fetchJson = fetchOgcJson) {
  if (tileSet?.tileMatrixSet) return Promise.resolve(normalizeTileMatrixSet(tileSet.tileMatrixSet));
  const href = tileMatrixSetHref(tileSet, baseUrl);
  if (!href) return Promise.reject(new Error('No tile matrix set'));
  return readTileMatrixSet(href, fetchJson);
}

/** Returns the tile URL template and its media type of a map or vector tileset, or null. */
export function tileTemplateOf(tileSet, mediaType) {
  const links = (tileSet?.links || []).filter((l) => l?.href && l?.type);
  const types = new Set(links.filter((l) => l.rel === 'item').map((l) => l.type));
  try {
    const href = tileSet?.dataType === 'vector'
      ? getVectorTileUrlTemplate(links.filter((l) => l.rel === 'item'), mediaType, VECTOR_MEDIA_TYPES)
      : getMapTileUrlTemplate(links, mediaType || MAP_MEDIA_TYPES.find((t) => types.has(t)));
    const link = links.find((l) => l.rel === 'item' && l.href === href);
    return { href, mediaType: link?.type || mediaType };
  } catch {
    return null;
  }
}

/** Reads an OGC API tileset into an OL tile grid, projection, URL function, and tile media type. */
export async function readOgcTileSet(url, { mediaType, projection } = {}) {
  const tileSet = await fetchOgcJson(url);
  const template = tileTemplateOf(tileSet, mediaType);
  if (!template) throw new Error('No tile link');
  const { projection: tmsProjection, tileMatrixSet } = await tileSetMatrixSet(tileSet, url);
  const sourceProjection = (projection && getProjection(projection)) || tmsProjection;
  if (!sourceProjection) throw new Error(`Unsupported CRS: ${tileMatrixSet.crs}`);
  const info = parseTileMatrixSet(
    { url, projection: sourceProjection },
    tileMatrixSet,
    template.href,
    tileSet.tileMatrixSetLimits,
  );
  return { ...info, mediaType: template.mediaType };
}

/** Returns the tilesets list URL of a collection for map or vector tiles. */
export function tilesetsUrlOf(collection, serviceUrl, kind) {
  const rel = kind === 'vector' ? 'tilesets-vector' : 'tilesets-map';
  const links = (collection?.links || []).filter((l) => (l.rel || '').toLowerCase().endsWith(rel) && l.href);
  const link = links.find((l) => /json/i.test(l.type || '')) || links.find((l) => !l.type);
  const base = `${serviceUrl.replace(/\/+$/, '')}/collections`;
  if (link) {
    try {
      return new URL(link.href, base + '/').href;
    } catch {
      return null;
    }
  }
  if (!collection?.id) return null;
  return `${base}/${encodeURIComponent(collection.id)}/${kind === 'vector' ? 'tiles' : 'map/tiles'}`;
}

/** Returns the JSON URL of one tileset of a tilesets list, or null. */
function tilesetUrlOf(tileset, listUrl) {
  const selfs = (tileset?.links || []).filter((l) => l.rel === 'self' && l.href);
  const link = selfs.find((l) => /json/i.test(l.type || '')) || selfs[0];
  if (!link) return null;
  try {
    return new URL(link.href, listUrl).href;
  } catch {
    return null;
  }
}

/** Picks the tileset of a collection in the map CRS, else Web Mercator for map tiles: { url, projection, mediaType } or null. */
export async function pickOgcTileSet(collection, serviceUrl, kind, mapProjection, fetchJson = fetchOgcJson) {
  const listUrl = tilesetsUrlOf(collection, serviceUrl, kind);
  if (!listUrl) return null;
  const list = await fetchJson(listUrl);
  const dataType = kind === 'vector' ? 'vector' : 'map';
  const tilesets = (list?.tilesets || []).filter((t) => !t.dataType || t.dataType === dataType);

  const candidates = await Promise.all(tilesets.map(async (t) => {
    const url = tilesetUrlOf(t, listUrl);
    let projection = ogcProjection(t.crs);
    if (!projection) {
      projection = await tileSetMatrixSet(t, listUrl, fetchJson).then((r) => r.projection).catch(() => null);
    }
    return url && projection ? { url, projection } : null;
  }));
  const known = candidates.filter(Boolean);
  const webMercator = getProjection('EPSG:3857');
  const ordered = [
    ...known.filter((c) => sameProjection(c.projection, mapProjection)),
    ...(kind === 'vector' ? [] : known.filter((c) => !sameProjection(c.projection, mapProjection) && sameProjection(c.projection, webMercator))),
  ];

  for (const c of ordered) {
    const tileSet = await fetchJson(c.url).catch(() => null);
    const template = tileSet && tileTemplateOf({ ...tileSet, dataType }, undefined);
    if (!template) continue;
    const inMapCrs = sameProjection(c.projection, mapProjection);
    return { url: c.url, projection: inMapCrs ? null : c.projection.getCode(), mediaType: template.mediaType };
  }
  return null;
}
