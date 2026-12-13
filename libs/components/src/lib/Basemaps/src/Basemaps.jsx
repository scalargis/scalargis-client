import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconImage } from '@scalargis/ui'
import { MapToolButton } from '../../components'
import BasemapItem from './BasemapItem'
import './style.css'

export default function Basemaps({ core, viewer, mainMap, config, actions, record, layers, selectedLayer }) {

  const { t } = useTranslation();

  const dispatch = config.dispatch;

  const [autoClose, setAutoClose] = useState(record.config_json && record.config_json.auto_close)
  const [opened, setOpened] = useState(record.config_json.opened === true ? true : false);

  const layersIds = layers.map(l => l.id);

  function selectLayer (layer) {
    const checked = viewer.config_json.checked.filter(c => { return !layersIds.includes(c); });
    if (layer) {
      checked.push(layer);
    }
    if (layer && autoClose) {
      setOpened(false);
    }
    dispatch(actions.layers_set_checked(checked));
  }

  return (
    record.target === 'mainmenu' ?
    <div className="basemaps-menu">
          { layers.map((item, i) => <BasemapItem key={item.id}  viewer={viewer} mainMap={mainMap} layer={item} 
            selected={selectedLayer && selectedLayer===item.id} setSelected={selectLayer} core={core} />) }
    </div> :
    <div className="basemaps map-controls">
      <MapToolButton
        icon={<IconImage />}
        title={record.title || t("basemaps", "Mapas de Base")}
        active={opened}
        aria-expanded={opened}
        onClick={(e) => { e.currentTarget.blur(); setOpened(!opened) } }
      />
      <div className={`basemaps-control${record?.config_json?.vertical === true ? " basemaps-control-vertical": ""}`} style={{ visibility: opened ? "visible": "hidden" }}>
        <div className="inline-flex flex-row flex-wrap">
          { (layers || []).map((item, i) => <BasemapItem key={item.id}  viewer={viewer} mainMap={mainMap} layer={item} 
            selected={selectedLayer && selectedLayer===item.id} setSelected={selectLayer} core={core} />) }
        </div>      
      </div>
    </div>
  )
}