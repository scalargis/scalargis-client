import { MAP_TOOLS } from '../../utils/mapTools';

export const MAPCONTROL_NAME = MAP_TOOLS.PRINT;

export const DEFAULT_DRAWING_TOOLS = ["Point", "LineString", "Polygon", "Select", "Modify"];
/** Returns the feature with the smallest area, so a click inside nested shapes takes the inner one. */
export function smallestFeature(features) {
  const area = (f) => {
    const g = f.getGeometry();
    return g && typeof g.getArea === 'function' ? g.getArea() : 0;
  };
  return (features || []).reduce((best, f) => (!best || area(f) < area(best) ? f : best), null);
}
