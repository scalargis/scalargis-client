import React from 'react';
import { withTranslation, useTranslation} from "react-i18next";
import { Alert, Button, Group, SegmentedControl, TextInput, Tooltip } from '@mantine/core';
import { CollapsiblePanel, confirm, notify, IconList, IconSave, IconX, IconInfoCircle } from '@scalargis/ui';

import * as i18n from '../../utils/i18n';

import { MainMenuButton } from '../../components';
import { foldDiacritics } from '../../utils/common';
import { addExtentMargin } from '../../utils/mapTools';
import Tree from './TOC/Tree';
import { traverseTree, findAllParents, findAllChildren, findChildrenToActivate } from './TOC/Model';

import './TOC/style.css';
export { default as configSchema } from './config.schema.json';


/**
 * Actions
 */
export const actions = {
  toc_action1: () => console.log('Called toc_helper')
}

/**
 * Main menu component
 */
export function MainMenu({ className, config, actions, record }) {

  const title = record.title ? i18n.translateValue(record.title, t("themes", "Temas")) : i18n.translateValue("themes", "Temas");

  return (
    <MainMenuButton
      title={title}
      className={className}
      icon={<IconList />}
      onClick={e => config.dispatch(actions.viewer_set_selectedmenu(record.id))}
    />
  )
}

/** Local date and time of an ISO stamp from the server. */
const formatStamp = (value) => (value ? new Date(value).toLocaleString() : '');

class Main extends React.Component {

  constructor(props) {
    super(props);

    const { core } = props;
    const { opened } = props.config.viewer.config_json;

    const API_URL = core.API_URL;

    this.state = {
      isDraggable: true,
      dragging: false,
      config: props.config,
      filter: '',
      filterToggled: [],
      opened: opened || [],
      API_URL: API_URL
    }
  }

  traverseTree = (items, cb, parent = {}) => {
    items = items || [];
    items.map((child, i) => {
      cb(child, i, items, parent);
      traverseTree(child.children, cb, child);
      return child;
    });
  };

  openTheme(e, id) {
    if (this.state.filter) {
      const { filterToggled } = this.state;
      this.setState({ filterToggled: filterToggled.includes(id) ? filterToggled.filter(i => i !== id) : [...filterToggled, id] });
      return;
    }

    const { opened } = this.state;
    const index = opened.indexOf(id);
    if (index === -1) opened.push(id);
    else opened.splice(index, 1);
    this.setState({ ...this.state, opened });

    if (this.props.actions.layers_set_opened && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.layers_set_opened(opened));
    }
  }

  toggle(id, layer_data, items) {
    const { activate_parents, activate_children, deactivate_children, open_children, viewer } = this.props.config;
    const { layers } = viewer.config_json;
    const checked = Object.assign([], viewer.config_json.checked);

    // Toggle selected
    const index = checked.indexOf(id);
    if (index === -1) checked.push(id);
    else checked.splice(index, 1);

    //Uncheck other nodes (parent with exclusive == true)
    if (items && items.length) {
      items.forEach(child => {
        const index = checked.indexOf(child.id);
        if (child.id !== id && index > -1) checked.splice(index, 1);
      });
    }

    // If checked, activate all parents
    if (index === -1 && ((activate_parents && layer_data?.activate_parents !== false)
      || layer_data?.activate_parents === true)) {
      const parents = findAllParents(layers, id).filter(i => !!i);
      parents.forEach(p => {
        const index = checked.indexOf(p);
        if (index === -1) checked.push(p);
      });
    }

    if (index === -1 && layer_data?.type === 'GROUP' && ((activate_children && layer_data?.activate_children !== false)
      || layer_data?.activate_children === true)) {
      findChildrenToActivate(layers, id).forEach(c => {
        if (!checked.includes(c)) checked.push(c);
      });
    }

    // If unchecked deactivate all children
    if (index > -1 && ((deactivate_children && layer_data?.deactivate_children !== false)
      || layer_data?.deactivate_children === true)) {
      const children = findAllChildren(layers, [id]);
      children.forEach(p => {
        const index = checked.indexOf(p);
        if (p !== id && index > -1) checked.splice(index, 1);
      });
    }

    // Update all changes
    this.setState({ ...this.state, checked });
    if (this.props.actions.layers_set_checked && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.layers_set_checked(checked));
    }

    // Open direct children if checked
    if ((open_children && layer_data?.open_children !== false) || layer_data?.open_children) {
      if (checked.includes(id) && layer_data.type === 'GROUP') {
        const { opened } = this.state;
        const index = opened.indexOf(id);
        if (index === -1) {
          opened.push(id);
          this.setState({ ...this.state, opened });

          if (this.props.actions.layers_set_opened && this.props.config.dispatch) {
            this.props.config.dispatch(this.props.actions.layers_set_opened(opened));
          }
        }
      }
    }
  }

  opacity(e, theme, value) {
    const { layers } = this.props.config.viewer.config_json;
    const update = Object.assign({}, theme);
    update.opacity = value / 100;
    this.setState({ ...this.state, layers: layers.map(l => l.id === theme.id ? update : l) });
    if (this.props.actions.layers_update_theme && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.layers_update_theme(update));
    }
  }

  removeThemes(themes) {
    this.setState({ ...this.state, confirmDeleteTheme: false });
    if (this.props.actions.viewer_remove_themes && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.viewer_remove_themes(themes));
    }
  }

  applyThemeChanges(theme) {
    const { layers } = this.props.config.viewer.config_json;
    const update = Object.assign({}, theme);
    this.setState({ ...this.state, layers: layers.map(l => l.id === theme.id ? update : l) });
    if (this.props.actions.layers_update_theme && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.layers_update_theme(update));
    }
  }

  moveTheme(fromIndex, fromParent, toIndex, toParent) {
    const { layers } = this.props.config.viewer.config_json;

    const parentIndex = layers.findIndex(i => i.id === fromParent);
    const targetIndex = layers.findIndex(i => i.id === toParent);
    const idIndex = parentIndex > -1 && Array.isArray(layers[parentIndex].children)
      ? layers[parentIndex].children.indexOf(fromIndex) : -1;

    if (idIndex === -1 || targetIndex === -1 || findAllChildren(layers, [fromIndex]).includes(toParent)) {
      return this.setState({ ...this.state, dragging: false });
    }

    if (fromParent === toParent && idIndex < toIndex) toIndex--;

    const updated = Object.assign([], layers);
    const source = { ...layers[parentIndex], children: [...layers[parentIndex].children] };
    updated.splice(parentIndex, 1, source);
    const target = fromParent === toParent
      ? source
      : { ...layers[targetIndex], children: [...(layers[targetIndex].children || [])] };

    source.children.splice(idIndex, 1);
    target.children.splice(toIndex, 0, fromIndex);
    updated.splice(targetIndex, 1, target);
    this.setState({ ...this.state, layers: updated, dragging: false });

    if (this.props.actions.layers_update_theme && this.props.config.dispatch) {
      this.props.config.dispatch(this.props.actions.layers_update_theme(source));
      if (target !== source) this.props.config.dispatch(this.props.actions.layers_update_theme(target));
    }
  };

  onZoomTheme(theme) {
    const { dispatch } = this.props.config;
    const { transform_extent, map_set_extent } = this.props.actions;

    // Dispatch zoom to theme action
    if (theme.crs && theme.bbox && transform_extent && map_set_extent && dispatch) {
      try {
        const projection = this.props.config.mainMap.getView().getProjection();
        const margin = theme.zoom_extent_margin ?? this.props.config.zoom_extent_margin ?? 5;
        const extent = addExtentMargin(transform_extent(theme.crs, projection.getCode(), theme.bbox.split(' ')), projection, margin);
        const center = [extent[0] + (extent[2] - extent[0])/2, extent[1] + (extent[3] - extent[1])/2]
        dispatch(map_set_extent(center, extent));
      } catch (e) {
          console.log(e);
       }
    }
  }

  /** Marks the themes the filter hides, and returns the ids of the matches and of their parents. */
  filterThemes(themes, filter) {
    const needle = foldDiacritics(filter);
    const textOf = n => foldDiacritics(i18n.translateValue(n.title || '')) + ' ' + foldDiacritics(i18n.translateValue(n.description || ''));
    const matches = filter
      ? themes.filter(n => n.id !== 'main' && !n.hidden && textOf(n).includes(needle)).map(n => n.id)
      : [];
    const path = new Set(matches);
    matches.forEach(id => findAllParents(themes, id).forEach(p => path.add(p)));
    const shown = new Set([...findAllChildren(themes, matches), ...path]);
    themes.forEach(n => { n.filtered = !!filter && !shown.has(n.id); });
    return path;
  }

  endDragging(e) {
    this.setState({ ...this.state, dragging: false })
  }


  changeFilter(e) {
    this.setState({ ...this.state, filter: e.target.value, filterToggled: [] });
  }

  clearFilter(e) {
    this.setState({ ...this.state, filter: '', filterToggled: [] });
  }

  requestSaveSession() {
    const { viewer } = this.props.config;
    if (!viewer.session || viewer.is_session) {
      this.saveSession();
      return;
    }
    const date = formatStamp(viewer.session.date);
    confirm({
      header: i18n.translateValue("saveSession", "Gravar sessão"),
      message: i18n.translateValue("replaceSessionMsg", `Já existe uma sessão gravada em ${date}. Substituir pelo mapa atual?`, undefined, undefined, undefined, { info: date }),
      severity: 'warning',
      acceptLabel: i18n.translateValue("replaceSession", "Substituir"),
      rejectLabel: i18n.translateValue("cancel", "Cancelar"),
      accept: () => this.saveSession()
    });
  }

  saveSession() {
    this.props.config.dispatch(this.props.actions.viewer_save_http_loading());

    //Get current session viewer config
    const { getViewerSessionConfig } = this.props.config.Models.MapModel;

    const { API_URL } = this.state;

    const viewer = this.props.config.viewer;
    const newconfig = getViewerSessionConfig(viewer);

    const record = {
      id: viewer.id,
      session_layers: Object.assign([], viewer?.session_layers),
      config_json: JSON.stringify(newconfig)
    }

    // Save request
    const options = {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      method: 'POST',
      body: JSON.stringify(record)
    }

    // Get logged user
    const logged = this.props.core.getLoggedUser();
    if (logged?.token) options.headers['X-API-KEY'] = logged.token;

    // Auth url. TODO: check for proxy
    let url = API_URL + '/app/viewer/session';
    url += '/' + record.id;
    fetch(url, options)
      .then(res => res.json())
      .then(res => {
        if (res.success) {
          notify.success(
            i18n.translateValue("saveSession", "Gravar sessão"),
            i18n.translateValue("saveSessionSuccessMsg", "A sessão foi gravada com sucesso.")
          );
          this.props.config.dispatch(this.props.actions.viewer_session_saved(res.session, this.props.config.history));
        } else {
          throw new Error(i18n.translateValue("saveSessionErrorMsg", "Não foi possível gravar a sessão."));
        }
      }).catch(error => {
        notify.error(
          i18n.translateValue("unexpectedError", "Ocorreu um erro inesperado"),
          i18n.translateValue("saveSessionErrorMsg", "Não foi possível gravar a sessão.")
        );
        this.props.config.dispatch(this.props.actions.viewer_save_http_error());
      });
  }

  loadSession() {
    this.props.config.dispatch(this.props.actions.viewer_session_load());
  }

  closeSession() {
    this.props.config.dispatch(this.props.actions.viewer_session_close());
  }

  sessionTooltip(viewer) {
    if (!viewer.session) return i18n.translateValue("noSessionInfo", "Ainda não gravou uma sessão.");
    const date = formatStamp(viewer.session.date);
    if (viewer.is_session) return i18n.translateValue("sessionSaveInfo", `Gravada em ${date}`, undefined, undefined, undefined, { info: date });
    return i18n.translateValue("openSessionInfo", `Abrir a sessão gravada em ${date}`, undefined, undefined, undefined, { info: date });
  }

  renderContent() {
    const {
      core,
      record,
      config,
      actions,
      withHeading
    } = this.props;

    const olmap = config.mainMap;
    const component_cfg = record.config_json || {};

    /*
    const { filter, opened, dragging } = this.state;
    const { layers, checked } = config.viewer.config_json;
    */
    const { filter, filterToggled, dragging } = this.state;
    const { layers, checked, opened } = config.viewer.config_json;

    if (!Array.isArray(layers)) return null;

    const main = layers.find(i => i.id === 'main');
    if (!main) return null;

    //User authentication
    const logged = core.getLoggedUser();

    // Filter themes
    const path = this.filterThemes(layers, filter);
    const expanded = new Set([...(opened || []), ...path]);
    filterToggled.forEach(id => expanded.has(id) ? expanded.delete(id) : expanded.add(id));

    // Get main items
    const tree = main.children.map(id => layers.find(l => l.id === id)).filter(i => !!i);

    // Compose actions
    const tocActions = {
      ...actions,
      open: this.openTheme.bind(this),
      toggle: this.toggle.bind(this),
      opacity: this.opacity.bind(this),
      moveTheme: this.moveTheme.bind(this),
      removeThemes: this.removeThemes.bind(this),
      onZoomTheme: this.onZoomTheme.bind(this),
      applyThemeChanges: this.applyThemeChanges.bind(this)
    }

    return (
      <div style={{ height: '100%' }}
        onMouseLeave={this.endDragging.bind(this)}
        onDrop={ev => {
          this.endDragging.bind(this)
        }}>

        <div id="layer-switcher" className={"plugin-main" + (dragging ? " dragging" : "")}>

          { !!withHeading && <h3>{i18n.translateValue("themes","Temas")}</h3> }

          { (!!logged?.token && !!config.viewer.allow_user_session) &&
            <Group justify="space-between" wrap="nowrap" gap={6} className="toc-session-toolbar mb-2">
              <SegmentedControl
                size="xs"
                aria-label={i18n.translateValue("sessionMode", "Mapa apresentado")}
                value={config.viewer.is_session ? 'session' : 'original'}
                onChange={value => value === 'session' ? this.loadSession() : this.closeSession()}
                data={[
                  {
                    value: 'original',
                    label: (
                      <Tooltip label={i18n.translateValue("closeSessionInfo", "Volta ao visualizador original. A sessão gravada não é apagada.")} disabled={!config.viewer.is_session} withinPortal>
                        <span>{i18n.translateValue("originalViewer", "Original")}</span>
                      </Tooltip>
                    )
                  },
                  {
                    value: 'session',
                    disabled: !config.viewer.session,
                    label: (
                      <Tooltip label={this.sessionTooltip(config.viewer)} withinPortal>
                        <span>{i18n.translateValue("session", "Sessão")}</span>
                      </Tooltip>
                    )
                  }
                ]}
              />
              <Button variant="subtle" size="compact-sm" type="button"
                leftSection={<IconSave />}
                onClick={e => this.requestSaveSession()}>
                {i18n.translateValue("saveSession", "Gravar sessão")}
              </Button>
            </Group>
          }

          { tree.length ? (
            <>
            { component_cfg.show_filter !== false ? (
              <Group className="ads-input-group" gap={0} wrap="nowrap" align="stretch" mb="xs">
                <TextInput
                  size="sm"
                  placeholder={`${i18n.translateValue('filter', "Filtro")}...`}
                  value={filter}
                  onChange={this.changeFilter.bind(this)}
                  style={{ flex: 1 }}
                />
                <Button
                  size="sm" type="button"
                  leftSection={<IconX />}
                  onClick={this.clearFilter.bind(this)}
                >
                  {i18n.translateValue('clear', "Limpar")}
                </Button>
              </Group>
            ) : null }
            </>
          ) : (
            <Alert color="informative" py="xs">
              <Group justify="center" gap="xs" wrap="nowrap">
                <IconInfoCircle />
                <span>{i18n.translateValue("noTocThemesMsg", "Não existem temas. Clique no menu + para adicionar.")}</span>
              </Group>
            </Alert>
          ) }

          <Tree
            id="main"
            deep={0}
            core={core}
            record={record}
            items={tree}
            config={config}
            layers={layers}
            checked={checked}
            opened={filter ? [...expanded] : opened}
            olmap={olmap}
            actions={tocActions}
            onDragStart={e => this.setState({ ...this.state, dragging: true })}
            isDraggable={this.state.isDraggable}
            setDraggable={(val) => this.setState({ ...this.state, isDraggable: val })}
          />

        </div>

      </div>
    );
  }

  render() {
    const { as, record } = this.props;
    const component_cfg = record.config_json || {};

    const title = record.title ? i18n.translateValue(record.title, i18n.translateValue("themes", "Temas")) : i18n.translateValue("themes", "Temas");
    const header = component_cfg.header ? i18n.translateValue(component_cfg.header, component_cfg.header) : title;

    if (as === 'panel') return (
      <CollapsiblePanel header={header} toggleable={false}>
        { this.renderContent() }
      </CollapsiblePanel>
    )

    if (as === 'button') return (
      <Button type="button">teste</Button>
    )

    // Render content
    return this.renderContent();
  }

}

export default Main;
