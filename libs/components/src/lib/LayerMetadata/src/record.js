import { capabilitiesUrl } from '../../utils/capabilitiesUrl';

const XLINK = 'http://www.w3.org/1999/xlink';
const TIMEOUT = 30000;

const services = new Map();

const children = (node, name) => Array.from(node.children).filter(child => child.localName === name);
const text = (node, name) => children(node, name)[0]?.textContent.trim() || '';

/** Returns an absolute http or https link, or null. */
export function webLink(value, base = window.location.href) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim(), base);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** Returns the record page for a GeoNetwork link that answers with XML, or null. */
export function geonetworkPage(link) {
  const url = new URL(link);
  const api = url.pathname.match(/^(.*\/srv\/(?:[a-z]{2,3}\/)?api\/(?:0\.1\/)?records\/[^/]+)\/formatters\/xml$/i);
  if (api) return url.origin + api[1];
  const service = url.pathname.match(/^(.*\/srv\/[a-z]{2,3})\/(?:csw|xml\.metadata\.get|xml_[\w.-]+)$/i);
  if (!service) return null;
  const params = [...url.searchParams].map(([key, value]) => [key.toLowerCase(), value]);
  const id = params.find(([key]) => key === 'uuid')?.[1] || params.find(([key]) => key === 'id')?.[1];
  if (!id || id.includes(',')) return null;
  return `${url.origin}${service[1]}/catalog.search#/metadata/${encodeURIComponent(id)}`;
}

/** Returns the link to the record of one WMS layer element, with a readable page before XML. */
function recordLink(layer, serviceUrl) {
  const links = children(layer, 'MetadataURL').map(node => {
    const resource = children(node, 'OnlineResource')[0];
    const href = resource?.getAttributeNS(XLINK, 'href') || resource?.getAttribute('xlink:href');
    return { format: text(node, 'Format'), url: webLink(href, serviceUrl) };
  }).filter(link => link.url);
  const html = links.find(link => /html/i.test(link.format));
  if (html) return html.url;
  return links.map(link => geonetworkPage(link.url)).find(Boolean) || links[0]?.url || null;
}

/** Returns the elements of a layer name, also when the service of a workspace lists it with no prefix. */
function findLayers(layers, name, serviceUrl) {
  const named = value => layers.filter(layer => text(layer, 'Name') === value);
  const exact = named(name);
  const [workspace, ...rest] = name.split(':');
  if (exact.length || !rest.length) return exact;
  const path = decodeURIComponent(new URL(serviceUrl).pathname).split('/');
  return path.includes(workspace) ? named(rest.join(':')) : [];
}

/** Lists the distinct records that the capabilities give for the layers of a WMS theme. */
export function readRecords(document, theme) {
  const serviceUrl = new URL(theme.url, window.location.href).href;
  const layers = Array.from(document.getElementsByTagNameNS('*', 'Layer'));
  const names = String(theme.layers || '').split(',').map(name => name.trim()).filter(Boolean);
  const records = new Map();
  names.forEach(name => {
    findLayers(layers, name, serviceUrl).forEach(layer => {
      const url = recordLink(layer, serviceUrl);
      if (url && !records.has(url)) records.set(url, { url, title: text(layer, 'Title') || name });
    });
  });
  return [...records.values()];
}

async function fetchCapabilities(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const document = new DOMParser().parseFromString(await response.text(), 'application/xml');
    if (!document.getElementsByTagNameNS('*', 'Layer').length) throw new Error('Invalid capabilities XML');
    return document;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the capabilities of a service once for each page load. A failed read is tried again at the next call. */
function loadCapabilities(url) {
  if (!services.has(url)) {
    const request = fetchCapabilities(url);
    services.set(url, request);
    request.catch(() => services.delete(url));
  }
  return services.get(url);
}

/** Reads the records that the service gives for the layers of a WMS theme. */
export async function discoverRecords(theme, core, viewer, utils) {
  if (theme.type !== 'WMS' || !theme.url || !theme.layers) return [];
  const records = readRecords(await loadCapabilities(capabilitiesUrl(theme, core, viewer, utils)), theme);
  const token = core.getLoggedUser?.()?.auth_token;
  const param = viewer.integrated_authentication_key || 'authkey';
  return records.map(record => ({ ...record, url: utils.removeAuthToken(record.url, { param, token }) }));
}
