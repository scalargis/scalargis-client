import React, { useEffect, useRef } from 'react'
import { View } from 'ol'
import { isEmpty } from 'ol/extent'
import 'ol/ol.css'
import './mainmap.css'
import { connect } from 'react-redux'
import  { addProjections, transformExtent } from '../model/MapModel'
import LayerTooltip from './LayerTooltip'


/** Returns the View options for the zoom and extent limits of a viewer, or null if it has none. */
function getViewConstraints(config_json, auth) {
  const { constrained_extent, show_full_extent, min_zoom, max_zoom, max_resolution, min_resolution,
    min_zoom_authenticated, max_zoom_authenticated, max_resolution_authenticated, min_resolution_authenticated,
  } = config_json;
  if (!constrained_extent && !min_zoom && !max_zoom && !max_resolution && !min_resolution &&
    !min_zoom_authenticated && !max_zoom_authenticated && !max_resolution_authenticated && !min_resolution_authenticated) return null;

  const viewOptions = {};
  if (constrained_extent) viewOptions['extent'] = constrained_extent;
  if (constrained_extent && show_full_extent !== false) viewOptions['showFullExtent'] = true;
  if (min_zoom) viewOptions['minZoom'] = min_zoom;
  if (max_zoom) viewOptions['maxZoom'] = max_zoom;
  if (max_resolution) viewOptions['maxResolution'] = max_resolution;
  if (min_resolution) viewOptions['minResolution'] = min_resolution;

  if (auth && auth.data && auth.data.authenticated) {
    if (min_zoom_authenticated) viewOptions['minZoom'] = min_zoom_authenticated;
    if (max_zoom_authenticated) viewOptions['maxZoom'] = max_zoom_authenticated;
    if (max_resolution_authenticated) viewOptions['maxResolution'] = max_resolution_authenticated;
    if (min_resolution_authenticated) viewOptions['minResolution'] = min_resolution_authenticated;
  }
  return viewOptions;
}

/** Returns true for an extent of four finite numbers that is not empty. */
function isUsableExtent(extent) {
  return Array.isArray(extent) && extent.length === 4 && extent.every(Number.isFinite) && !isEmpty(extent);
}

function MainMap(props) {
  const { olMap, config, viewer, mainMapEl, core, dispatch, auth } = props;

  const appliedConstraints = useRef(null);
  const lastMapMove = useRef({});

  useEffect(() => {
    if (!config) return;
    if (olMap && mainMapEl.current) olMap.setTarget(mainMapEl.current);
    const { center, extent } = config.config_json;

    const constraints = getViewConstraints(config.config_json, auth);
    const previous = appliedConstraints.current;
    appliedConstraints.current = JSON.stringify(constraints);
    if (constraints || (previous && previous !== 'null')) olMap.setView(new View(constraints || {}));

    if (center) olMap.getView().setCenter(center);
    if (isUsableExtent(extent)) olMap.getView().setResolution(olMap.getView().getResolutionForExtent(extent));

    // Attach on change center event
    function onMoveEnd() {
      const center = olMap.getView().getCenter();
      const extent = olMap.getView().calculateExtent();
      lastMapMove.current = { center, extent };
      dispatch(core.actions.map_set_extent(center, extent));
    }
    olMap.on('moveend', onMoveEnd);

    // Load Projections
    if (viewer.config_json.crs_list && Array.isArray(viewer.config_json.crs_list)) {
      addProjections(viewer.config_json.crs_list);
    }

    if (viewer?.config_json?.className) {
      dispatch(core.actions.map_add_class(viewer?.config_json?.className));
    }

    return () => {
      olMap.un('moveend', onMoveEnd);
    }
  }, [config]);

  const { center, extent } = viewer.config_json;
  useEffect(() => {
    if (!olMap) return;
    if (center === lastMapMove.current.center && extent === lastMapMove.current.extent) return;

    // Apply programatic center and extent
    if (isUsableExtent(extent)) {
      const resolution = olMap.getView().getResolutionForExtent(extent);
      olMap.getView().setResolution(resolution);
      olMap.getView().fit(extent, olMap.getSize(), { closest: true });
    }
    else if (center) olMap.getView().setCenter(center);
  }, [center, extent]);

  const { constrained_extent, show_full_extent, min_zoom, max_zoom, max_resolution, min_resolution,
    min_zoom_authenticated, max_zoom_authenticated, max_resolution_authenticated, min_resolution_authenticated,
  } = viewer.config_json;
  useEffect(() => {
    if (!olMap) return;
    const constraints = getViewConstraints(viewer.config_json, auth);
    const key = JSON.stringify(constraints);
    if (!constraints || key === appliedConstraints.current) return;
    appliedConstraints.current = key;

    // Recreate view with constrained extent and min and max zoom
    olMap.setView(new View({
      ...constraints,
      center: olMap.getView().getCenter(),
      zoom: olMap.getView().getZoom()
    }));
  }, [constrained_extent, show_full_extent, min_zoom, max_zoom, max_resolution, min_resolution, min_zoom_authenticated, max_zoom_authenticated, max_resolution_authenticated, min_resolution_authenticated]);


  // OpenLayers reads the container size once and caches it. Anything that
  // resizes the map box - a scrollbar appearing, the topbar reflowing, a menu
  // toggle, a themed chrome change - left the canvas at its old width, painting
  // the container's background beside the map. Watch the box itself instead. The frame coalesces bursts and keeps the observer from
  // re-entering; updateSize only touches the canvas, never the observed box, so
  // this cannot feed itself.
  useEffect(() => {
    const el = mainMapEl.current;
    if (!olMap || !el || typeof ResizeObserver === 'undefined') return;

    let frame = null;
    const observer = new ResizeObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        olMap.updateSize();
      });
    });
    observer.observe(el);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
    }
  }, [olMap]);

  // Set map size
  let map_style = {};
  if (viewer?.size?.width != null) map_style = {...map_style, width : viewer.size.width};
  if (viewer?.size?.height != null) map_style = {...map_style, height : viewer.size.height}; 

  return (
    <div id="map" ref={mainMapEl} style={{...map_style}} className={viewer?.className}>
        { props.children }
        <LayerTooltip olMap={olMap} />
      </div>
  )
}

export default connect(state => ({
  auth: state.root.auth,
  config: state.root.config,
  viewer: state.root.viewer
}))(MainMap);
