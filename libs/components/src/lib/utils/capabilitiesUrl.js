/** Returns the GetCapabilities URL of a WMS or WMTS theme, with the login key and the map proxy that it needs. */
export function capabilitiesUrl(theme, core, viewer, utils) {
  const url = new URL(theme.url, window.location.href);
  for (const key of [...url.searchParams.keys()]) {
    if (['request', 'service', 'version'].includes(key.toLowerCase())) url.searchParams.delete(key);
  }
  url.searchParams.set('SERVICE', String(theme.type).toUpperCase() === 'WMTS' ? 'WMTS' : 'WMS');
  url.searchParams.set('REQUEST', 'GetCapabilities');
  if (theme.version) url.searchParams.set('VERSION', theme.version);
  const auth = core.getLoggedUser?.();
  if (utils.isUrlAppHostname(url.href) && viewer.integrated_authentication && auth?.auth_token) {
    url.searchParams.set(viewer.integrated_authentication_key || 'authkey', auth.auth_token);
  }
  return utils.isUrlAppOrigin(url.href) ? url.href : core.MAP_PROXY_URL + encodeURIComponent(url.href);
}
