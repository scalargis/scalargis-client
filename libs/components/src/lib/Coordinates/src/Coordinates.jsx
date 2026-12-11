import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation} from "react-i18next";
import { v4 as uuidV4 } from 'uuid';
import { transform } from 'ol/proj'
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Menu,
  NativeSelect,
  NumberInput,
  Pagination,
  Radio,
  Select,
  TextInput,
} from '@mantine/core';
import OlFeature from 'ol/Feature';
import OlPoint from 'ol/geom/Point'
import OlFormatGeoJSON from 'ol/format/GeoJSON';
import * as OlProj from 'ol/proj';

import { IconDownload, IconAlignJustify, IconGlobe, IconSearch, IconX, IconInfoCircle } from '@scalargis/ui';
import { MapToolButton } from '../../components';
import { MAPCONTROL_NAME } from './utils';

import './style.css';


export default function Coordinates({ core, config, actions, dispatch, record }) {

  const { viewer, mainMap, Models } = config; 
  const { selected_menu } = viewer.config_json;
  const { exclusive_mapcontrol } = viewer;
  const { getProjectionSrid } = Models.MapModel;  
  const { coordinates }  = viewer;

  const { t } = useTranslation();

  const [listCRS, setListCRS] = useState([]);
  const [CRS, setCRS] = useState(null);
  const [coordX, setCoordX] = useState(null);
  const [coordY, setCoordY] = useState(null);
  const [units, setUnits] = useState('m');
  const [showDegrees, setShowDegrees] = useState(false);
  const [optLatitude, setOptLatitude] = useState('N');
  const [optLongitude, setOptLongitude] = useState('W');
  // Draft text of the DMS fields. coordX/coordY stay the single source of truth
  // (unsigned degrees, hemisphere in optLongitude/optLatitude) - these only hold
  // what is being typed until it is committed on blur.
  const [dmsLon, setDmsLon] = useState('');
  const [dmsLat, setDmsLat] = useState('');
  const [newCoord, setNewCoord] = useState(null);
  const [resultsPage, setResultsPage] = useState(1);

  const userRoles = useMemo(()=>{
    const logged = core.getLoggedUser();
    let user_roles = [];
    if (logged && logged.userroles && logged.userroles.length) {
      user_roles = [...logged.userroles];
    }
    return user_roles;
  }, []);

  const isInactive = selected_menu === record.id && exclusive_mapcontrol !== MAPCONTROL_NAME;

  const longitudeOptions = [
    { value: 'E', label: t("E", "E") },
    { value: 'W', label: t("W", "O") }
  ];
  const latitudeOptions = [
    { value: 'N', label: t("N", "N") },
    { value: 'S', label: t("S", "S") }
  ];


  // Prime's SplitButton had an empty label and no default action — only its
  // dropdown mattered, so one Menu-wrapped download button replaces the pair.
  const renderSaveBtn = data => (
    <Menu>
      <Menu.Target>
        <ActionIcon
          type="button"
          radius={0}
          aria-label={t("exportResults", "Exportar resultados")}
          title={t("exportResults", "Exportar resultados")}
        >
          <IconDownload />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={<IconAlignJustify />}
          onClick={() => exportItem(data, 'csv')}
        >
          CSV
        </Menu.Item>
        <Menu.Item
          leftSection={<IconGlobe />}
          onClick={() => exportItem(data, 'geojson')}
        >
          GeoJSON
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );

  const serializeCoordinatesGeoJSON = (list) => {
    const features = [];

    const component_cfg = record ? record.config_json : null;

    let crs = null;
    if (component_cfg && component_cfg.export_crs) {
      crs = component_cfg.export_crs;
    } else if (viewer.config_json && viewer.config_json.export_crs) {
      crs = viewer.config_json.export_crs;    
    } else if (viewer.config_json && viewer.config_json.display_crs) {
      crs = viewer.config_json.display_crs;
    } else {
      crs = 4326;
    }

    const parser = new OlFormatGeoJSON();
    const parseOptions = {
      dataProjection: 'EPSG:' + crs,
      featureProjection: mainMap.getView().getProjection().getCode()
    };

    if (list.length && list[0]?.results['EPSG:' + crs]?.precision) {
      parseOptions["decimals"] = String(list[0].results['EPSG:' + crs].precision).length - 1;
    }

    list.forEach(item => {
      const rec =  new OlFeature({
        geometry: new OlPoint(item.coordinates)
      });

      Object.entries(item.results).map(([key, elem]) => {
        let found = true;            
        if (listCRS && listCRS.length) {
          const ss = listCRS.find(c => c.value == key);
          if (!ss) {
            found = false;
          } 
        }
        if (found) {
          const field_prefix = (key || '').replace(':','');

          let x = elem.coordinates[0];
          let y = elem.coordinates[1];

          //Set output precision
          if (elem?.precision) {
            const precision = elem.precision;
            x = (Math.round(x * precision)  / precision);
            y = (Math.round(y * precision)  / precision)
          }

          rec.set(field_prefix + '_x', x);
          rec.set(field_prefix + '_y', y);
        }
      });

      features.push(rec);
    });

    //const geojson = parser.writeFeatures(features, parseOptions);
    const geojson = parser.writeFeaturesObject(features, parseOptions);

    // Hack: OL does not serialize with CRS attribute
    //json.crs = { "type": "name", "properties": { "name": "urn:ogc:def:crs:EPSG::4326" } }
    const crsinfo = {
      "type": "name",
      "properties": {
          "name": "urn:ogc:def:crs:EPSG::" + crs
      }
    };
    geojson.crs = crsinfo;    
    const data = JSON.stringify(geojson);

    return data;
  }

  const serializeCoordinatesCSV = (list) => {

    if (list == null || !list.length) {
      return null;
    }    
    
    const col_dlm = ';';
    const ln_dlm = '\n';

    const keys  = [];
    let csv = '';
    
    //Build field names
    const fields = [];
    Object.entries(list[0].results).map(([key, elem]) => {
      let found = true;
      if (listCRS && listCRS.length) {
        const ss = listCRS.find(c => c.value == key);
        if (!ss) {
          found = false;
        } 
      }
      if (found) {
        keys.push(key);      
        const field_prefix = (key || '').replace(':','');      
        fields.push((field_prefix + '_x').replace(':',''));
        fields.push((field_prefix + '_y').replace(':',''));
      }
    });
    csv = fields.join(col_dlm);
    csv += ln_dlm;

    //Build values
    const rows = [];
    list.forEach(item => {
      const values = [];     
      keys.forEach(key => {
        let found = true;            
        if (listCRS && listCRS.length) {
          const ss = listCRS.find(c => c.value == key);
          if (!ss) {
            found = false;
          } 
        }
        if (found) {
          let x = item.results[key].coordinates[0];
          let y = item.results[key].coordinates[1];
          //Set output precision
          if (item.results[key]?.precision) {
            const precision = item.results[key]?.precision;
            x = (Math.round(x * precision)  / precision);
            y = (Math.round(y * precision)  / precision)
          }
          values.push(x);
          values.push(y);
        }
      });
      rows.push(values.join(col_dlm));
    });
    csv += rows.join(ln_dlm);

    return csv;
  }  

  function transformCoordinatesByApi() {

    if (!CRS || coordX == null || coordY == null || coordX === '' || coordY === '') return;

    let x = parseFloat(coordX);
    let y = parseFloat(coordY);

    if (!isFinite(x) || !isFinite(y)) return;

    // Degree fields hold the magnitude only - the hemisphere selects carry the sign.
    if (['dms', 'dm', 'dd'].includes(units)) {
      if (optLongitude === 'W' && x > 0) x = x * -1;
      if (optLatitude === 'S' && y > 0) y = y * -1;
    }

    const url = core.API_URL + '/app/utils/transcoord';

    const options = {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'        
      },
      method: 'POST',
      body: JSON.stringify({ x: x, y: y, srid: getProjectionSrid(CRS)})
    }

    fetch(url, options).then(res => {
        return res.json();
    }).then(result => {
        if (result.results) {
          const trans_coords = {};
          viewer.config_json.crs_list.forEach(crs => {
            let coords = [];
            if (result.results[crs.code]) {
              coords = [result.results[crs.code].x, result.results[crs.code].y];

              //Set precision for user role
              let precision = crs.precision;
              if (crs.precision_roles?.length && userRoles?.length) {
                const rp = crs.precision_roles.find(elem => (elem?.roles || []).some(item => userRoles.includes(item)));
                if (rp?.precision) {
                  precision = rp?.precision;
                }
              }

              trans_coords[crs.code] = { code: crs.code, title: crs.title, description: crs.description, 
                srid: crs.srid, precision: precision, coordinates: coords }
            }
          });          
          const new_coords = trans_coords[mainMap.getView().getProjection().getCode()].coordinates;    
          const item = { id: uuidV4(), coordinates: new_coords, crs: mainMap.getView().getProjection().getCode(), results: trans_coords };
          setNewCoord(item);
          zoomItem(item);
        }
    })
    .catch(error => {
        console.log('error', error);
    })
  }   
  
  /** Returns the DMS magnitude in decimal degrees, or NaN when it is missing or out of range. */
	function convertDMS2DD (dms, maxDegrees = 180) {
    const parts = String(dms).replace(/[º°'"]/g, ' ').trim().split(/\s+/);

    const d = Math.abs(parseFloat(parts[0]));
    const m = isFinite(parseFloat(parts[1])) ? parseFloat(parts[1]) : 0;
    const s = isFinite(parseFloat(parts[2])) ? parseFloat(parts[2]) : 0;

    if (!isFinite(d) || m >= 60 || s >= 60) return NaN;

    const value = d + m/60 + s/3600;
    return value > maxDegrees ? NaN : value;
  }

  /** Formats decimal degrees as "DDDº MM' SS.SS''". */
  function convertDD2DMS (deg, is_lon) {
    const total = Math.round(Math.abs(deg) * 360000);
    const d = String(Math.floor(total / 360000)).padStart(is_lon ? 3 : 2, '0');
    const m = String(Math.floor((total % 360000) / 6000)).padStart(2, '0');
    const s = ((total % 6000) / 100).toFixed(2).padStart(5, '0');
    return `${d}º ${m}' ${s}''`;
  }

  /** Formats decimal degrees as "DDDº MM.MMMMM'". */
  function convertDD2DM (deg, is_lon) {
    const total = Math.round(Math.abs(deg) * 6000000);
    const d = String(Math.floor(total / 6000000)).padStart(is_lon ? 3 : 2, '0');
    const m = ((total % 6000000) / 100000).toFixed(5).padStart(8, '0');
    return `${d}º ${m}'`;
  }

  function formatCoordValue (value, units, is_lon) {
    if (value == null || value === '') return '';
    if (units === 'dms') {
      return convertDD2DMS(value, is_lon);
    }
    if (units === 'dm') {
      return convertDD2DM(value, is_lon);
    }
    if (units === 'dd') {
      // Half-typed values arrive as strings ("-", "8.") - leave those alone.
      return typeof value === 'number' ? Math.abs(value) : value;
    }
    return value;
  }

  // Decimal degree fields: a typed minus sign picks the hemisphere instead of
  // being stored, so the value itself stays positive.
  function changeDegreeValue (value, is_lon) {
    const setValue = is_lon ? setCoordX : setCoordY;

    if (value === '' || value == null) {
      setValue(null);
      return;
    }

    if (typeof value === 'number' && value < 0) {
      if (is_lon) setOptLongitude('W'); else setOptLatitude('S');
      setValue(Math.abs(value));
      return;
    }

    setValue(value);
  }

  /** Formats typed text into the "DDDº MM' SS.SS" mask, or "DDDº MM.MMMMM" for dm, as the user types. */
  function maskDegreeMinuteSecond (text, degreeDigits) {
    const isDM = units === 'dm';
    const sizes = isDM ? [degreeDigits] : [degreeDigits, 2];
    const groups = String(text).replace(/,/g, '.').split(/[^\d.]+/);
    const trailingSeparator = groups.length > 1 && groups[groups.length - 1] === '';
    if (trailingSeparator) groups.pop();
    if (groups[0] === '') groups.shift();

    const fields = [];
    for (const size of sizes) {
      if (!groups.length) break;
      const group = groups[0].replace(/\./g, '');
      if (group.length > size) {
        fields.push(group.slice(0, size));
        groups[0] = group.slice(size);
        continue;
      }
      groups.shift();
      const closed = groups.length > 0 || trailingSeparator;
      fields.push(closed ? group.padStart(size, '0') : group);
      if (!closed) break;
    }

    let last = null;
    if (fields.length === sizes.length && groups.length) {
      const [whole, ...rest] = (isDM ? groups[0] : groups.join('')).split('.');
      let integer = whole;
      let decimals = rest.join('');
      const hasDot = rest.length > 0;
      if (!hasDot && integer.length > 2) {
        decimals = integer.slice(2);
        integer = integer.slice(0, 2);
      }
      last = integer.slice(0, 2) + (hasDot || decimals ? '.' + decimals.slice(0, isDM ? 5 : 2) : '');
    }

    let out = fields[0] || '';
    if (fields.length > 1 || last !== null || (fields.length === 1 && fields[0].length === degreeDigits && trailingSeparator)) out += 'º ';
    if (fields.length > 1) out += fields[1];
    if (!isDM && (last !== null || (fields.length === 2 && fields[1].length === 2 && trailingSeparator))) out += "' ";
    if (last !== null) out += last;
    return out;
  }

  /** Applies the DMS mask to a typed change; deleting a trailing symbol keeps the digits. */
  function changeDegreeMinuteSecond (text, is_lon) {
    const previous = is_lon ? dmsLon : dmsLat;
    const setDraft = is_lon ? setDmsLon : setDmsLat;
    const degreeDigits = is_lon ? 3 : 2;

    if (text.trim().startsWith('-')) {
      if (is_lon) setOptLongitude('W'); else setOptLatitude('S');
    }

    let next = maskDegreeMinuteSecond(text, degreeDigits);
    if (text.length < previous.length && next === previous) {
      next = maskDegreeMinuteSecond(previous.replace(/[^\d.]+$/, ''), degreeDigits);
    }
    setDraft(next);
  }

  // DMS fields commit on blur: parse the draft into coordX/coordY and write the
  // normalized text back. Unreadable text falls back to the last good value.
  function commitDegreeMinuteSecond (text, is_lon) {
    const setValue = is_lon ? setCoordX : setCoordY;
    const setDraft = is_lon ? setDmsLon : setDmsLat;
    const current = is_lon ? coordX : coordY;

    if (!text || !text.trim()) {
      setValue(null);
      setDraft('');
      return;
    }

    const value = convertDMS2DD(text, is_lon ? 180 : 90);

    if (!isFinite(value)) {
      setDraft(formatCoordValue(current, units, is_lon));
      return;
    }

    if (text.trim().startsWith('-')) {
      if (is_lon) setOptLongitude('W'); else setOptLatitude('S');
    }

    setValue(value);
    setDraft(formatCoordValue(value, units, is_lon));
  }

  function download(filename, text, format) {
    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(text));
    element.setAttribute('download', filename + '.' + format);
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  }

  // Remove all items
  function removeAll() {
    dispatch(actions.viewer_set_coordinates([]));
  }

  // Zoom to coordinates
  function zoomItem(item) {
    if (item && item.coordinates) {
      const coords = transform(item.coordinates, item.crs || mainMap.getView().getProjection(), mainMap.getView().getProjection());
      const extent = [coords[0] - 500, coords[1] - 500, 
                      coords[0] + 500, coords[1] + 500];

      const srid = getProjectionSrid(mainMap.getView().getProjection()); 
      dispatch(actions.map_set_extent(coords, extent));
    }
  }

  // Export item
  function exportItem(data, format='geojson') {
    let text = '';
    switch (format) {
      case 'csv':
        text = serializeCoordinatesCSV([data], format);
        break;
      case 'geojson':
        text = serializeCoordinatesGeoJSON([data], format);
        break;
      default:
        text = serializeCoordinatesGeoJSON([data], format);
    }
    download('coordenadas', text, format);
  }

  // Export all results
  function exportAll(format='geojson') {
    let text = '';
    switch (format) {
      case 'csv':
        text = serializeCoordinatesCSV(coordinates, format);
        break;
      case 'geojson':
        text = serializeCoordinatesGeoJSON(coordinates, format);
        break;
      default:
        text = serializeCoordinatesGeoJSON(coordinates, 'geojson');
    }    
    download('coordenadas', text, format);
  }  

  // Remove one item
  function removeItem(item) {
    const index = coordinates.findIndex(c => c.id === item.id);
    if (index === -1) return;
    const updated = [...coordinates];
    updated.splice(index, 1);
    dispatch(actions.viewer_set_coordinates(updated));
  }   

  function renderCoordinatesItem(data) {
    return (data ? (
      <div className="col-12 coordinates-item">
        <Group className="coordinates-item-tools" justify="flex-end" gap={0}>
          <MapToolButton
            radius={0}
            icon={<IconSearch />}
            title={t("zoomToElement", "Aproximar ao elemento")}
            onClick={e => zoomItem(data)}
          />
          {renderSaveBtn(data)}
          <MapToolButton
            radius={0}
            icon={<IconX />}
            title={t("removeElement","Remover elemento")}
            onClick={e => removeItem(data)}
          />
        </Group>
        <table>
          <tbody>
          { Object.entries(data.results).map(([key, item]) => {
            let found = true;            
            if (listCRS && listCRS.length) {
              const ss = listCRS.find(c => c.value == key);
              if (!ss) {
                found = false;
              } 
            }

            if (found) {
              let crs_units = 'm';
              const prj = OlProj.get(item.code);
              if (prj) {
                crs_units = prj.getUnits();
              }

              return <React.Fragment key={key}>
                  <tr>
                    <td colSpan="2" className="coordinates-item-title">{item.title} ({item.code})</td>
                  </tr>          
                  <tr>
                    <td>{crs_units === 'degrees'? 'lon (dd): ' : (crs_units ? 'x (' +  crs_units + '): ': 'x: ')}<span>{(Math.round(item.coordinates[0] * item.precision)  / item.precision)}</span></td>
                    <td>{crs_units === 'degrees'? 'lat (dd): ' : (crs_units ? 'y (' +  crs_units + '): ': 'y: ')}<span>{(Math.round(item.coordinates[1] * item.precision)  / item.precision)}</span></td>
                  </tr>
                  {crs_units === 'degrees' &&
                  <>
                    <tr>
                      <td>lon: <span>{convertDD2DMS(item.coordinates[0], true)} {item.coordinates[0] < 0 ? t("W", "O") : t("E", "E")}</span></td>
                      <td>lat: <span>{convertDD2DMS(item.coordinates[1], false)} {item.coordinates[1] < 0 ? t("S", "S") : t("N", "N")}</span></td>
                    </tr>
                    <tr>
                      <td colSpan="2">{t("degreesDecimalMinutes", "Graus / Minutos decimais")}</td>
                    </tr>
                    <tr>
                      <td>lon: <span>{convertDD2DM(item.coordinates[0], true)} {item.coordinates[0] < 0 ? t("W", "O") : t("E", "E")}</span></td>
                      <td>lat: <span>{convertDD2DM(item.coordinates[1], false)} {item.coordinates[1] < 0 ? t("S", "S") : t("N", "N")}</span></td>
                    </tr>
                  </>
                  }
                </React.Fragment>
            } else {
              return null;
            }
          }) }
          </tbody>
        </table>
      </div> ) : null
    );
  }

  useEffect(()=>{
    let list = viewer.config_json.crs_list.map( item => ({ label: (item.title + ' (' + item.code + ')'),
      value: item.code}));

    if (record && record.config_json && record.config_json.crs_list && record.config_json.crs_list.length) {
      list = (viewer.config_json.crs_list || []).filter( c => {
        return record.config_json.crs_list.includes(c.srid);
      }).map( item => ({ label: (item.title + ' (' + item.code + ')'), value: item.code}));
    }

    setListCRS(list);

    if (record.config_json.selected_crs) {
      let selectedCRS;
      
      if (Number.isInteger(record.config_json.selected_crs)) {
        selectedCRS = viewer.config_json.crs_list.find( item => item.srid ==  record.config_json.selected_crs);
      } else {
        selectedCRS = viewer.config_json.crs_list.find( item => item.code ==  record.config_json.selected_crs);
      }

      if (selectedCRS) {
        if (list.find( item => item.value == selectedCRS.code)) {
          setCRS(selectedCRS.code);
        }
      }
    }

  }, []);

  useEffect(() => {      
    if (newCoord) dispatch(actions.viewer_set_coordinates([newCoord, ...coordinates]));
  }, [newCoord]);   

  useEffect(() => {
    let isDegrees = false;
    if (CRS) {
      const prj = OlProj.get(CRS);
      if (prj) {
        const units = prj.getUnits();
        if (units === 'degrees') isDegrees = true;
      }
    }

    setCoordX(null);
    setCoordY(null);
    setShowDegrees(isDegrees);
    setUnits(isDegrees ? 'dd' : 'm');
  }, [CRS]);

  // Keep the DMS drafts derived from the value: switching units reformats them,
  // and committing one normalizes what was typed into "008º 30' 15.00''".
  useEffect(() => {
    if (!['dms', 'dm'].includes(units)) return;
    setDmsLon(formatCoordValue(coordX, units, true));
    setDmsLat(formatCoordValue(coordY, units, false));
  }, [units, coordX, coordY]);

  useEffect(() => {
    if (coordinates && coordinates.length > 0) dispatch(actions.viewer_set_selectedmenu('coordinates'));
  }, [coordinates]);


  let msg = t("searchByCoordinateInfo", "Clique no mapa para obter as coordenadas ou indique os seus valores através seguinte formulário.");
  if (isInactive) msg = t("searchByCoordinateNotActive", "Clique no botão do menu principal para ativar a ferramenta e depois clique no mapa para obter as coordenadas. Poderá também indicar os valores das coordenadas através do formulário.");

  const previousResults = (coordinates || []).slice(1);
  const resultsPageSize = 9;
  const resultsPages = Math.ceil(previousResults.length / resultsPageSize);
  const safeResultsPage = Math.min(resultsPage, resultsPages) || 1;

  return (
    <div>

      { (isInactive || !coordinates?.length) ?
        <div className="mt-2 mb-3">
          <Alert color="informative" py="xs">
            <Group justify="center" gap="xs" wrap="nowrap">
              <IconInfoCircle />
              <span>{msg}</span>
            </Group>
          </Alert>
        </div> : null }

      {(showDegrees &&
      <div className="grid formgrid mt-2">
          <div className="field col-12">
            <Select
              label={t("coordinateSystem", "Sistema de Coordenadas")}
              data={listCRS}
              value={CRS}
              onChange={(value) => value && setCRS(value)}
              allowDeselect={false}
              placeholder={t("selectCRS", "Selecione um CRS")}
              className="w-full"
            />
          </div>
          <div className="field col-12">
            <Radio.Group value={units} onChange={setUnits}>
              <Radio size="md" value="dd" label={t("decimalDegrees", "Graus decimais")} mb={4} />
              <Radio size="md" value="dms" label={`${t("degrees", "Graus")} / ${t("minutes", "Minutos")} / ${t("seconds", "Segundos")}`} mb={4} />
              <Radio size="md" value="dm" label={t("degreesDecimalMinutes", "Graus / Minutos decimais")} />
            </Radio.Group>
          </div>
          <div className="field col-12">
          { units === 'dd' &&
            <div className="grid formgrid">
              <div className="field col-12">
                <label>{t("longitude", "Longitude")}</label>
                <Group gap={0} wrap="nowrap">
                  <NativeSelect
                    value={optLongitude}
                    onChange={e => setOptLongitude(e.target.value)}
                    data={longitudeOptions}
                    aria-label={t("longitude", "Longitude")}
                    w={72}
                  />
                  <NumberInput
                    value={formatCoordValue(coordX, 'dd', true)}
                    onChange={(value) => changeDegreeValue(value, true)}
                    aria-label={t("longitude", "Longitude")}
                    hideControls
                    decimalScale={8}
                    style={{ flex: 1 }}
                  />
                </Group>
              </div>
              <div className="field col-12">
                <label>{t("latitude", "Latitude")}</label>
                <Group gap={0} wrap="nowrap">
                  <NativeSelect
                    value={optLatitude}
                    onChange={e => setOptLatitude(e.target.value)}
                    data={latitudeOptions}
                    aria-label={t("latitude", "Latitude")}
                    w={72}
                  />
                  <NumberInput
                    value={formatCoordValue(coordY, 'dd', false)}
                    onChange={(value) => changeDegreeValue(value, false)}
                    aria-label={t("latitude", "Latitude")}
                    hideControls
                    decimalScale={8}
                    style={{ flex: 1 }}
                  />
                </Group>
              </div>
            </div>
          }
          { ['dms', 'dm'].includes(units) &&
            // Full-width rows, not the md:col-6 halves the metric form uses: the
            // side panel is ~330px, so a half leaves ~85px next to the hemisphere
            // select - not enough for the select to show its letter, let alone for
            // the field to show a "008º 30' 15.00''".
            <div className="grid formgrid">
              <div className="field col-12">
                <label>{t("longitude", "Longitude")}</label>
                <Group gap={0} wrap="nowrap">
                  <NativeSelect
                    value={optLongitude}
                    onChange={e => setOptLongitude(e.target.value)}
                    data={longitudeOptions}
                    aria-label={t("longitude", "Longitude")}
                    w={72}
                  />
                  <TextInput
                    value={dmsLon}
                    onChange={(e) => changeDegreeMinuteSecond(e.target.value, true)}
                    onBlur={(e) => commitDegreeMinuteSecond(e.target.value, true)}
                    placeholder={units === 'dm' ? "008º 30.25000'" : "008º 30' 15.00''"}
                    aria-label={t("longitude", "Longitude")}
                    style={{ flex: 1 }}
                  />
                </Group>
              </div>
              <div className="field col-12">
                <label>{t("latitude", "Latitude")}</label>
                <Group gap={0} wrap="nowrap">
                  <NativeSelect
                    value={optLatitude}
                    onChange={e => setOptLatitude(e.target.value)}
                    data={latitudeOptions}
                    aria-label={t("latitude", "Latitude")}
                    w={72}
                  />
                  <TextInput
                    value={dmsLat}
                    onChange={(e) => changeDegreeMinuteSecond(e.target.value, false)}
                    onBlur={(e) => commitDegreeMinuteSecond(e.target.value, false)}
                    placeholder={units === 'dm' ? "39º 30.25000'" : "39º 30' 15.00''"}
                    aria-label={t("latitude", "Latitude")}
                    style={{ flex: 1 }}
                  />
                </Group>
              </div>
            </div>
          }
          </div>
        </div>
      )}
      {(!showDegrees &&
      <div className="grid formgrid mt-2">
            <div className="field col-12">
              <Select
                label={t("coordinateSystem", "Sistema de Coordenadas")}
                data={listCRS}
                value={CRS}
                onChange={(value) => value && setCRS(value)}
                allowDeselect={false}
                placeholder={t("selectCRS", "Selecione um CRS")}
                className="w-full"
              />
            </div>
            <div className="field col-12 md:col-6">
                <NumberInput id="coordX" label="X" value={coordX ?? ''} onChange={(value) => setCoordX(value === '' ? null : value)} hideControls decimalScale={8} className="w-full" />
            </div>
            <div className="field col-12 md:col-6">
                <NumberInput id="coordY" label="Y" value={coordY ?? ''} onChange={(value) => setCoordY(value === '' ? null : value)} hideControls decimalScale={8} className="w-full" />
            </div>
        </div>)}
      <div className="card text-center">
        <Button
            leftSection={<IconSearch />}
            onClick={e => { transformCoordinatesByApi(); }}
        >
          {t("locate","Localizar")}
        </Button>
        </div>

      { ( coordinates && coordinates.length && coordinates.length > 0 ? 
        <React.Fragment>
          <hr className="rounded" />

          <Group justify="flex-end" gap="xs" style={ {padding: "1rem 0"} }>
            <Button
              variant="outline"
              size="xs"
              title={t("clearResults", "Limpar resultados")}
              leftSection={<IconX />}
              onClick={e => removeAll()}
            >
              {t("clear", "Limpar")}
            </Button>
            <Button
              variant="outline"
              size="xs"
              title={t("exportResults", "Exportar resultados")}
              leftSection={<IconDownload />}
              onClick={e => exportAll('csv')}
            >
              CSV
            </Button>
            <Button
              variant="outline"
              size="xs"
              title={t("exportResults", "Exportar resultados")}
              leftSection={<IconDownload />}
              onClick={e => exportAll('geojson')}
            >
              GeoJSON
            </Button>
          </Group>

          { renderCoordinatesItem(coordinates[0]) }
        </React.Fragment> : null
      ) }

      { ( coordinates.length > 1 ?
        <React.Fragment><h4>{t("previousResults", "Resultados anteriores")}</h4>
          <div className="coordinates-results" style={{fontSize: ".8rem"}}>
            { previousResults
                .slice((safeResultsPage - 1) * resultsPageSize, safeResultsPage * resultsPageSize)
                .map(item => (
                  <React.Fragment key={item.id}>
                    { renderCoordinatesItem(item) }
                  </React.Fragment>
                )) }
            { resultsPages > 1 &&
              <Group justify="center" mt="xs">
                <Pagination size="sm" siblings={0} total={resultsPages} value={safeResultsPage} onChange={setResultsPage} />
              </Group> }
          </div>
        </React.Fragment> : null)
      }

    </div>
  )

}