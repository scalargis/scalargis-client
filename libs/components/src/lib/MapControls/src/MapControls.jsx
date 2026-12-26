import React, { useEffect, useState } from 'react';
import { useTranslation} from "react-i18next";
import { Checkbox } from '@mantine/core';
import { IconBullseye, IconInfoCircle, IconGlobe, IconList } from '@scalargis/ui';
import { MapToolButton } from '../../components';
import { MAP_TOOLS, mapToolOff, findComponentId } from '../../utils/mapTools';
import ZoomToExtent from 'ol/control/ZoomToExtent';
import DragBox from 'ol/interaction/DragBox';
import {
  DragRotate,
  defaults as defaultInteractions,
} from 'ol/interaction';
import { FullScreen, Rotate, Zoom, defaults as defaultControls } from 'ol/control';
import './style.css';

let mapControls;
let mapInteractions;
let zoomToExtentControl;
let dragBoxInteraction;

export default function MapControls({ viewer, mainMap, core, dispatch, actions, record }) {

  const { exclusive_mapcontrol } = viewer;
  const coordinates_control = viewer.config_json.map_controls.find(c => c.id === 'Coordinates');
  const coordinatesActive = !!coordinates_control && (coordinates_control.exclusive ? exclusive_mapcontrol === MAP_TOOLS.COORDINATES : !!coordinates_control.active);
  const feature_info_control = viewer.config_json.map_controls.find(c => c.id === 'FeatureInfo');
  const featureInfoActive = !!feature_info_control && (feature_info_control.exclusive ? exclusive_mapcontrol === MAP_TOOLS.FEATURE_INFO : !!feature_info_control.active);
  const geo_location_control = viewer.config_json.map_controls.find(c => c.id === 'GeoLocation');
  // Coerced, not just defaulted - see the same lines in GeoLocation.jsx: a
  // control declared without a tracking key fed `checked={undefined}` to the
  // Mantine Checkbox, which is the uncontrolled-to-controlled React warning.
  const geoLocationActive = !!geo_location_control?.active;
  const geoLocationTracking = !!geo_location_control?.tracking;
  const geo_location_component = viewer?.config_json?.components?.length ? viewer.config_json.components.find(c => c.config_json &&
    c.config_json.map_control === 'GeoLocation') : null;
  const { viewer_update_mapcontrol, viewer_set_selectedmenu, viewer_set_exclusive_mapcontrol } = actions;

  const { t, i18n } = useTranslation();

  const [dragBox, setDragBox] = useState(false);

  const [geoLocationSettings, setGeoLocationSettings] = useState(false);

  useEffect(() => {
    if (!mainMap || !viewer?.loaded) return;

    const elem_zoom = document.createElement('span');
    elem_zoom.classList.add("pi", "pi-window-maximize", "p-c");

    const zoom_opts = {
      label: elem_zoom,
      tipLabel: t("showTotalExtent", "Ver extensão total")
    }

    if (viewer && viewer.config_json && viewer.config_json.full_extent) {
      zoom_opts['extent'] = viewer.config_json.full_extent;
      zoomToExtentControl = new ZoomToExtent(zoom_opts);
    } else {
      zoomToExtentControl = new ZoomToExtent(zoom_opts);
    }

    const options = {
      attribution: false,
      zoomOptions: { zoomInTipLabel: t("zoomIn", "Aproximar"), zoomOutTipLabel: t("zoomOut", "Afastar") },
      rotateOptions: { tipLabel: t("resetRotation", "Repor a rotação") }
    };
    if (viewer.config_json.exclude_map_controls && viewer.config_json.exclude_map_controls.length > 0) {
      viewer.config_json.exclude_map_controls.forEach(o => {
        options[o] = false;
      });
    }

    const fullScreenControl = new FullScreen({
      tipLabel: t("toggleFullscreen", "Ativar/desativar ecrã inteiro")
    });

    //mapControls = defaultControls(options).extend([fullScreenControl, zoomToExtentControl]);
    mapControls = defaultControls(options);
    if (viewer.config_json.exclude_map_controls && viewer.config_json.exclude_map_controls.length > 0) {
      if (!viewer.config_json.exclude_map_controls.includes('fullscreen')) {
        mapControls = mapControls.extend([fullScreenControl]);
      }
      if (!viewer.config_json.exclude_map_controls.includes('zoomtoextent')) {
        mapControls = mapControls.extend([zoomToExtentControl]);
      }
    } else {
      mapControls = defaultControls(options).extend([fullScreenControl, zoomToExtentControl]);
    }
    mapControls.forEach(c => {
      c.setTarget(document.getElementById('map-controls'));
      mainMap.addControl(c);
    });

    dragBoxInteraction = new DragBox();
    //mapInteractions = defaultInteractions({altShiftDragRotate:false, pinchRotate: false});
    mapInteractions = defaultInteractions({ altShiftDragRotate: false, pinchRotate: false });
    if (viewer.config_json.exclude_map_controls && viewer.config_json.exclude_map_controls.length > 0) {
      if (!viewer.config_json.exclude_map_controls.includes('rotate')) {
        mapInteractions = mapInteractions.extend([
          new DragRotate({
            condition: (evt) => {
              const browserEvent = evt.originalEvent;
              return browserEvent.ctrlKey;
            }
          })
        ]);
      }
    }
    mapInteractions = mapInteractions.extend([
      dragBoxInteraction
    ]);
    mapInteractions.forEach(i => mainMap.addInteraction(i));

    function zoomToBox(e) {
      const box = dragBoxInteraction.getGeometry();
      mainMap.getView().fit(box);
      setDragBox(false);
    }

    // Add event
    dragBoxInteraction.on('boxend', zoomToBox);

    // mainMap is a module singleton that outlives this component, so remove
    // exactly what this effect added - a remount would stack a duplicate set
    // and each extra DragPan multiplies the pan. The module vars are
    // reassigned by the next mount, so capture this run's collections.
    const addedControls = mapControls;
    const addedInteractions = mapInteractions;
    return () => {
      addedInteractions.forEach(i => mainMap.removeInteraction(i));
      addedControls.forEach(c => mainMap.removeControl(c));
    }
  }, [mainMap, viewer?.loaded]);

  useEffect(() => {
    if (!mainMap) return;
    mainMap.getControls().forEach(c => {
      if (c instanceof Zoom) {
        const zoomIn = c.element.querySelector('.ol-zoom-in');
        const zoomOut = c.element.querySelector('.ol-zoom-out');
        if (zoomIn) zoomIn.title = t("zoomIn", "Aproximar");
        if (zoomOut) zoomOut.title = t("zoomOut", "Afastar");
      } else if (c instanceof Rotate) {
        const btn = c.element.querySelector('button');
        if (btn) btn.title = t("resetRotation", "Repor a rotação");
      } else if (c instanceof ZoomToExtent) {
        const btn = c.element.querySelector('button');
        if (btn) btn.title = t("showTotalExtent", "Ver extensão total");
      } else if (c instanceof FullScreen) {
        const btn = c.element.querySelector('button');
        if (btn) btn.title = t("toggleFullscreen", "Ativar/desativar ecrã inteiro");
      }
    });
  }, [i18n.language, mainMap]);

  // Toggle coordinates control
  function toggleCoordinatesControl() {
    toggleExclusiveControl(coordinates_control, coordinatesActive, MAP_TOOLS.COORDINATES);
  }

  // Toggle feature info control
  function toggleFeatureInfoControl() {
    toggleExclusiveControl(feature_info_control, featureInfoActive, MAP_TOOLS.FEATURE_INFO);
  }

  /** Turns a map click tool on or off, and opens its menu when it turns on. */
  function toggleExclusiveControl(control, isActive, name) {
    const active = !isActive;
    if (!control.exclusive) dispatch(viewer_update_mapcontrol({ ...control, active }));
    if (active) {
      const menuId = viewer.config_json.components.find(c => c?.config_json?.map_control === name)?.id || findComponentId(viewer, name);
      if (menuId) dispatch(viewer_set_selectedmenu(menuId));
      dispatch(viewer_set_exclusive_mapcontrol(name));
    } else {
      dispatch(mapToolOff(actions, viewer, name));
    }
  }

  // Toggle geo location control
  function toggleGeoLocationControl() {
    const active = !geoLocationActive;
    dispatch(viewer_update_mapcontrol({ ...geo_location_control, active }));
    if (active && geo_location_component) dispatch(viewer_set_selectedmenu('geolocation'));
  }

  function toggleGeoLocationTracking(val) {
    const tracking = val;
    dispatch(viewer_update_mapcontrol({ ...geo_location_control, tracking }));
  }

  function getComponentMapButton(type) {
    if (type === 'Coordinates') {
      return (!!coordinates_control && !!coordinates_control.show_button) ?
        <MapToolButton key={type}
          title={coordinates_control.title || t("getCoordinates","Obter coordenadas")}
          icon={<IconBullseye />}
          active={coordinatesActive}
          onClick={e => { e.currentTarget.blur(); toggleCoordinatesControl() }}
        /> : null;
    } else if (type === 'FeatureInfo') {
      return (!!feature_info_control && !!feature_info_control.show_button) ?
        <MapToolButton key={type}
          title={feature_info_control.title || t("identifyElements", "Identificar elementos")}
          icon={<IconInfoCircle />}
          active={featureInfoActive}
          onClick={e => { e.currentTarget.blur(); toggleFeatureInfoControl() }}
        /> : null;
    } else if (type === 'GeoLocation') {
      return (!!geo_location_control && !!geo_location_control.show_button && !!window.navigator.geolocation) ?
        <div className="map-controls-geolocation" key={type}
          onMouseOver={e => { setGeoLocationSettings(true); }}
          onMouseLeave={e => { setGeoLocationSettings(false); }}>
          <MapToolButton
            title={geo_location_control.title || t("myLocation", "A minha localização")}
            icon={<IconGlobe />}
            active={geoLocationActive}
            onClick={e => { e.currentTarget.blur(); toggleGeoLocationControl() }}
          />
          <div className="btn-geolocation-options" style={!geoLocationActive || !geoLocationSettings ? { display: "none" } : {}}
            onMouseLeave={e => { setGeoLocationSettings(false); }}
          >
            <Checkbox
              size="xs"
              checked={geoLocationTracking}
              onChange={e => { toggleGeoLocationTracking(e.currentTarget.checked); }}
              label={t("myLocationUpdatePosition", "Atualizar posição")}
            />
          </div>
        </div> : null;
    } else if (type === 'TOC') {
      const toc_control = viewer.config_json.map_controls.find(c => c.type === 'TOC');
      return (!!toc_control && !!toc_control.show_button) ?
        <MapToolButton key={type}
          title={toc_control.title || t("themes", "Temas")}
          icon={<IconList />}
          onClick={e => { e.currentTarget.blur(); dispatch(viewer_set_selectedmenu(toc_control.menu || 'toc')); }}
        /> : null;
    } else {
      return null;
    }
  }

  // Apply state
  if (dragBoxInteraction) dragBoxInteraction.setActive(dragBox);

  return (
    <div id="map-controls" className="map-controls">
      
      {viewer?.loaded && viewer.config_json.map_controls.map(c => {
        return getComponentMapButton(c.type);
      })}

    </div>
  )
}