import { useContext, useEffect, useRef } from "react";
import OlFormatMVT from 'ol/format/MVT';
import OlFormatGeoJSON from 'ol/format/GeoJSON';
import OlVectorTileLayer from 'ol/layer/VectorTile';
import OlSourceVectorTile from 'ol/source/VectorTile';
import TileState from 'ol/TileState';
import OlStyleStyle from "ol/style/Style";
import OlStyleStroke from "ol/style/Stroke";
import OlStyleFill from "ol/style/Fill";
import OlStyleCircle from "ol/style/Circle";
import AppContext from "../../../AppContext";
import { readOgcTileSet } from "../../model/ogcTileSet";
import { getResolutionForScale } from '../../model/MapModel';

/** Vector tile style from the shared WFS/Features style fields. */
function buildStyle(config) {
  const style_color = config.style_color === null ? null : (config.style_color ? `rgba(${config.style_color})` : 'black');
  const style_stroke_color = config.style_stroke_color === null ? null : (config.style_stroke_color ? `rgba(${config.style_stroke_color})` : 'black');
  const style_stroke_width = config.style_stroke_width === null ? null : (typeof config.style_stroke_width === 'undefined' ? 1 : Number(config.style_stroke_width));

  const style_objs = {
    image: new OlStyleCircle({
      radius: 6,
      fill: new OlStyleFill({ color: style_color }),
      stroke: new OlStyleStroke({ color: style_stroke_color, width: style_stroke_width })
    })
  };
  if (style_color) {
    style_objs['fill'] = new OlStyleFill({ color: style_color });
  }
  if (style_stroke_color || style_stroke_width) {
    style_objs['stroke'] = new OlStyleStroke({ color: style_stroke_color, width: style_stroke_width });
  }
  return new OlStyleStyle(style_objs);
}

/** True when the config sets a style field. */
function hasStyle(config) {
  return config.style_color !== undefined
    || config.style_stroke_color !== undefined
    || config.style_stroke_width !== undefined;
}

const OGCVectorTileLayer = ({ config, source, group, checked }) => {

  const { mainMap } = useContext(AppContext);
  const layer = useRef();

  const MAX_CONCURRENT = 4;
  const MAX_RETRIES = 3;
  let active = 0;
  const queue = [];

  function runNext() {
    while (active < MAX_CONCURRENT && queue.length) {
      active++;
      queue.shift()().finally(() => { active--; runNext(); });
    }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchWithRetry(url, attempt = 0) {
    const res = await fetch(url);
    if (res.status === 429 && attempt < MAX_RETRIES) {
      const retryAfter = Number(res.headers.get('Retry-After'));
      const delay = retryAfter ? retryAfter * 1000 : 500 * 2 ** attempt;
      await sleep(delay);
      return fetchWithRetry(url, attempt + 1);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  }

  useEffect(() => {
    if (!mainMap) return;

    if (source && config.attributions) {
      source.setAttributions(config.attributions);
    }

    let cancelled = false;

    const tileLoadFunction = (tile, url) => {
      tile.setLoader((extent, resolution, projection) => {
        queue.push(async () => {
          try {
            const data = await fetchWithRetry(url);
            const format = tile.getFormat();
            tile.setFeatures(
              format.readFeatures(data, {
                extent,
                featureProjection: projection,
              })
            );
          } catch {
            tile.setState(TileState.ERROR);
          }
        });
        runNext();
      });
    };

    layer.current = new OlVectorTileLayer({
      ...config,
      preload: 0,
      updateWhileAnimating: false,
      updateWhileInteracting: false,
      visible: config.active,
      source: source || null,
      ...(hasStyle(config) ? { style: buildStyle(config) } : {})
    });

    if (!source) {
      readOgcTileSet(config.url, { mediaType: config.mediaType, projection: config.projection })
        .then((info) => {
          if (cancelled) return;
          const mvt = /mapbox-vector-tile|mvt/i.test(config.mediaType || info.mediaType || '');
          layer.current.setSource(new OlSourceVectorTile({
            format: mvt ? new OlFormatMVT() : new OlFormatGeoJSON(),
            projection: info.projection,
            tileGrid: info.grid,
            tileUrlFunction: info.urlFunction,
            tileLoadFunction,
            attributions: config.attributions
          }));
        })
        .catch((e) => console.error(`OGC API tileset ${config.url}: ${e.message}`));
    }

    if (config.min_resolution) layer.current.setMinResolution(config.min_resolution);
    if (config.max_resolution) layer.current.setMaxResolution(config.max_resolution);
    if (config.min_scale) {
      layer.current.setMinResolution(getResolutionForScale(config.min_scale, mainMap.getView().getProjection().getUnits()));
    }
    if (config.max_scale) {
      layer.current.setMaxResolution(getResolutionForScale(config.max_scale, mainMap.getView().getProjection().getUnits()));
    }

    group.getLayers().push(layer.current);

    return () => {
      cancelled = true;
      group.getLayers().remove(layer.current);
    };

  }, [mainMap]);

  // Toggle layer visibility
  useEffect(() => {
    layer.current.setVisible(checked.includes(config.id))
  }, [checked]);

  // Changed config
  useEffect(() => {
    layer.current.setProperties(config);
    layer.current.set('selectable', config.selectable);
    layer.current.setOpacity(config.opacity);
    if (hasStyle(config)) layer.current.setStyle(buildStyle(config));
    layer.current.changed();
  }, [config]);

  return null;
};

export default OGCVectorTileLayer;
