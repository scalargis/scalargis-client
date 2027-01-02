import OlSourceImageWMS from 'ol/source/ImageWMS';
import OlSourceTileWMS from 'ol/source/TileWMS';

import { findOlLayer } from './map';

const filteredSources = new WeakMap();

const quote = (text) => `'${text.replace(/'/g, "''")}'`;

/** Turns a WFS "contains" pattern (* . !) into a CQL pattern (% _ \). */
const toCqlPattern = (pattern) => {
  const literal = (char) => ('%_\\'.includes(char) ? `\\${char}` : char);
  let result = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '!' && i + 1 < pattern.length) result += literal(pattern[++i]);
    else if (char === '*') result += '%';
    else if (char === '.') result += '_';
    else result += literal(char);
  }
  return result;
}

/** Turns search conditions into a CQL filter, or null with no condition. */
export const conditionsToCql = (conditions) => {
  if (!conditions?.length) return null;
  return conditions.map(({ field, operator, value, ignoreAccents }) => {
    const column = `"${field.replace(/"/g, '""')}"`;
    const name = ignoreAccents ? `strStripAccents(${column})` : column;
    return operator === 'equal'
      ? `${name} = ${quote(String(value))}`
      : `${name} ILIKE ${quote(toCqlPattern(value))}`;
  }).join(' AND ');
}

/** Takes the CQL_FILTER out of a WMS URL. */
const splitUrlFilter = (url) => {
  const start = (url || '').indexOf('?');
  if (start < 0) return { url, filter: null };
  const params = url.slice(start + 1).split('&');
  const param = params.find(p => /^cql_filter=/i.test(p));
  if (!param) return { url, filter: null };
  const text = param.slice(param.indexOf('=') + 1).replace(/\+/g, ' ');
  let filter = text;
  try { filter = decodeURIComponent(text); } catch { filter = text; }
  return { url: `${url.slice(0, start)}?${params.filter(p => p !== param).join('&')}`, filter };
}

/** Tells if the only WMS layer of a source is the feature type of the search. */
const showsFeatureType = (source, cfg) => {
  const [type, prefix] = String(cfg.feature_type || '').split(':').reverse();
  const [name, workspace] = String(source.getParams().LAYERS || '').split(':').reverse();
  const typePrefix = cfg.feature_prefix || prefix;
  return !!type && name === type && (!workspace || !typePrefix || workspace === typePrefix);
}

/** Shows on the map layer of a search only the features that match, or restores its own filter when cql is null. */
export const setMapFilter = (map, cfg, owner, cql) => {
  const source = map && cfg?.layer_id ? findOlLayer(cfg.layer_id, map)?.getSource?.() : null;
  if (!(source instanceof OlSourceImageWMS || source instanceof OlSourceTileWMS)) return;

  let state = filteredSources.get(source);
  if (!state) {
    if (!cql || !showsFeatureType(source, cfg)) return;
    const url = source.getUrl ? source.getUrl() : source.getUrls()?.[0];
    const { url: cleanUrl, filter: urlFilter } = splitUrlFilter(url);
    const param = source.getParams().CQL_FILTER;
    state = { url, cleanUrl, param, original: param || urlFilter, searches: new Map() };
    filteredSources.set(source, state);
  }

  if ((state.searches.get(owner) || null) === (cql || null)) return;
  if (cql) state.searches.set(owner, cql);
  else state.searches.delete(owner);

  const active = state.searches.size > 0;
  if (state.cleanUrl !== state.url) source.setUrl(active ? state.cleanUrl : state.url);
  source.updateParams({
    CQL_FILTER: active
      ? [state.original, ...state.searches.values()].filter(Boolean).map(f => `(${f})`).join(' AND ')
      : state.param
  });
  if (!active) filteredSources.delete(source);
}
