import { useContext, useEffect, useRef } from "react";
import OLTileLayer from "ol/layer/Tile";
import OlSourceTileImage from "ol/source/TileImage";
import AppContext from "../../../AppContext";
import { readOgcTileSet } from "../../model/ogcTileSet";

const OGCMapTileLayer = ({ config, source, group, checked }) => {

  const { mainMap } = useContext(AppContext);
  const layer = useRef();
  
  useEffect(() => {
    if (!mainMap) return;

    if (source && config.attributions) {
      source.setAttributions(config.attributions);
    }

    let cancelled = false;

    layer.current = new OLTileLayer({
      ...config,
      source: source || null
    });
    group.getLayers().push(layer.current);

    if (!source) {
      readOgcTileSet(config.url, { mediaType: config.mediaType, projection: config.projection })
        .then((info) => {
          if (cancelled) return;
          layer.current.setSource(new OlSourceTileImage({
            projection: info.projection,
            tileGrid: info.grid,
            tileUrlFunction: info.urlFunction,
            attributions: config.attributions
          }));
        })
        .catch((e) => console.error(`OGC API tileset ${config.url}: ${e.message}`));
    }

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
  }, [config]);  

  return null;
};

export default OGCMapTileLayer;