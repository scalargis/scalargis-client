import React, { useEffect, useState } from 'react';
import i18next from 'i18next';

import { i18n } from '../../components';
import { renderHtml } from '../../utils/html';
import { IconExternalLink } from '@scalargis/ui';
import { discoverRecords, webLink } from './record';


const formatMetadataValue = (element) => {
    if (element.type === 'html') {
        return <div dangerouslySetInnerHTML={{__html: element.value}} />
    } else if (element.type === 'hyperlink') {
        return (
            <a href={element.url} target="_blank" rel="noopener noreferrer" style={{"textDecoration": "none"}}>
                <IconExternalLink className="mr-2" />{ element.value || element.url }
            </a>
        );
    } else {
        return element.value || '';
    }
};

/** The link to the record of a layer: the URL of its config, else the one that its WMS service gives. */
function RecordLinks({ theme, core, viewer, models }) {
  const override = webLink(theme.metadata?.url);
  const [records, setRecords] = useState([]);

  useEffect(() => {
    setRecords([]);
    if (override) return undefined;
    let live = true;
    discoverRecords(theme, core, viewer, models.Utils)
      .then(found => { if (live) setRecords(found); })
      .catch(() => { if (live) setRecords([]); });
    return () => { live = false; };
  }, [override, theme.type, theme.url, theme.layers, theme.version]);

  const links = override ? [{ url: override }] : records;
  if (!links.length) return null;

  return (
    <div className="field grid">
        <div className="col-4">{i18next.t("metadata", "Metadados")}</div>
        <div className="col-8">
          {links.map(link => (
            <div key={link.url}>
              <a href={link.url} target="_blank" rel="noopener noreferrer" style={{"textDecoration": "none"}}>
                <IconExternalLink className="mr-2" />{i18next.t("openMetadataDetails","Abrir Ficha")}{links.length > 1 ? `: ${link.title}` : ''}
              </a>
            </div>
          ))}
        </div>
    </div>
  );
}

class ThemeInfo extends React.Component {
  
  getTypeDescription(type) {
      switch(type) {
        case 'OSM': return 'Open Street Map';
        case 'BING': return 'Bing Maps';
        case 'WMS': return 'Web Map Service';
        case 'WFS': return 'Web Feature Service';
        case 'ArcGISMap': return 'ArcGIS REST - Map Service';
        case 'KML': return 'Keyhole Markup Language';
        case 'GeoJSON': return 'GeoJSON';
        case 'GROUP': return 'Grupo';
        default: return type;
      }
  }

  render() {
    const { viewer, mainMap, core, theme, actions, models } = this.props;
    return (
      <div>
        <div className="field grid">
            <div className="col-4">{i18next.t("title", "Título")}</div>
            <div className="col-8">{i18n.translateValue(theme.title)}</div>
        </div>
        { theme.description ?
        <div className="field grid">
            <div className="col-4">{i18next.t("description", "Descrição")}</div>
            <div className="col-8">{renderHtml(theme.description)}</div>
        </div> : null }
        <RecordLinks theme={theme} core={core} viewer={viewer} models={models} />
        { (theme.metadata && theme.metadata.data) ?
            theme.metadata.data.map(d => {
                return (
                    <div className="field grid">
                        <div className="col-4">{d.title || d.name}</div>
                        <div className="col-8">{formatMetadataValue(d)}</div>
                    </div>
                )
            }) : null }        
        { (theme.exclude_service_metadata !== true) ?
        (<>               
            <div className="field grid">
                <div className="col-4">{i18next.t("type", "Tipo")}</div>
                <div className="col-8">{this.getTypeDescription(theme.type)}</div>
            </div>
            { !['GROUP'].includes(theme.type) ? (
            <div className="grid">
                <div className="col-4">URL</div>
                <div className="col-8" style={{wordBreak: "break-all"}}>{theme.url}</div>
            </div>
            ) : null }
            { !['GROUP', 'ArcGISMap'].includes(theme.type) ? (
            <div className="field grid">
                <div className="col-4">{i18next.t("coordinateSystem", "Sistema de Coordenadas")}</div>
                <div className="col-8">
                    { theme.crs_options ? (
                        <ul>
                        { theme.crs_options.split(',').map((t, j) => (
                            <li key={j}>{t}</li>
                        ))}
                        </ul>
                    ) : theme.crs ? (
                        <ul><li>{`EPSG:${theme.crs}`}</li></ul>
                    ) : null }
                </div>
            </div>
            ) : null }
            { ['WMS'].includes(theme.type) ? (
            <div className="field grid">
                <div className="col-4">{i18next.t("getMapFormats", "Formatos de GetMap")}</div>
                <div className="col-8">
                    { theme.get_map_formats ? (
                        <ul>
                        { theme.get_map_formats.split(',').map((t, j) => (
                            <li key={j}>{t}</li>
                        ))}
                        </ul>
                    ) : null }
                </div>
            </div>
            ) : null }
            { ['WMS'].includes(theme.type) ? (
            <div className="field grid">
                <div className="col-4">{i18next.t("getFeatureInfoFormats", "Formatos de GetFeatureInfo")}</div>
                <div className="col-8">
                    { theme.get_feature_info_formats ? (
                        <ul>
                        { theme.get_feature_info_formats.split(',').map((t, j) => (
                            <li key={j}>{t}</li>
                        ))}
                        </ul>
                    ) : null }
                </div>
            </div>
            ) : null }
        </>
        ) : null }

        { core.renderComponents({
          region: 'theme_info_tools',
          props: { layer: theme, actions, viewer, mainMap, models },
          separator: " "
        })}

      </div>
    );
  }
}

export default ThemeInfo;