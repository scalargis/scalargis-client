import { getCenter, getHeight, getWidth } from 'ol/extent';
import { metresToUnits } from './metres';

/** Names of the core tools that can hold the map clicks in `viewer.exclusive_mapcontrol`. */
export const MAP_TOOLS = Object.freeze({
  COORDINATES: 'Coordinates',
  FEATURE_INFO: 'FeatureInfo',
  MAP_TOOLS: 'MapTools',
  DRAW_TOOLS: 'DrawTools',
  PRINT: 'Print',
  INTERSECT_LAYERS: 'IntersectLayers',
  STREET_VIEW: 'StreetView'
});

/** Gives the action that turns the named tool off by hand: off for the start tool, back to the start tool for any other. */
export function mapToolOff(actions, viewer, name) {
  if (viewer?.exclusive_mapcontrol === name && viewer?.default_mapcontrol === name) {
    return actions.viewer_set_exclusive_mapcontrol(null);
  }
  return actions.viewer_release_exclusive_mapcontrol(name);
}

/** Gives the id of the first component record of a viewer that has the type, or null. */
export function findComponentId(viewer, type) {
  return (viewer?.config_json?.components || []).find(c => c.type === type)?.id || null;
}

/** Grows an extent around its centre so a zoom to it stops at the scale 1:minScale, 100 when not set and no limit when 0. */
export function applyMinScale(extent, map, minScale, getResolutionForScale) {
  const scale = minScale ?? 100;
  if (!extent || !map || !(scale > 0) || !getResolutionForScale) return extent;
  const size = map.getSize();
  if (!size) return extent;
  const resolution = getResolutionForScale(scale, map.getView().getProjection().getUnits());
  const width = size[0] * resolution;
  const height = size[1] * resolution;
  if (getWidth(extent) >= width || getHeight(extent) >= height) return extent;
  const [x, y] = getCenter(extent);
  return [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
}

/** Grows an extent on each side by a percentage of its size, and by at least minMetres on the ground. */
export function addExtentMargin(extent, projection, percent, minMetres = 2) {
  if (!extent || !projection || !(percent > 0)) return extent;
  const minimum = metresToUnits(projection, getCenter(extent), minMetres);
  const dx = Math.max(getWidth(extent) * percent / 100, minimum);
  const dy = Math.max(getHeight(extent) * percent / 100, minimum);
  return [extent[0] - dx, extent[1] - dy, extent[2] + dx, extent[3] + dy];
}
