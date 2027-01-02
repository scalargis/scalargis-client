import React from "react";
import { withTranslation } from "react-i18next";
import Tree from "./Tree";
import { ActionIcon, Checkbox, Radio } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconSquare, IconCog, IconArrowsToCenter } from '@scalargis/ui';
import DraggableItem from './DraggableItem';
import Legend from "./Legend";

import { i18n } from '../../../components';
import { renderHtml } from '../../../utils/html';

class Node extends React.Component {

  state = { detailsOpen: this?.props?.data?.details_opened || false }

  isChecked() {
    const { data, checked } = this.props;
    return checked.indexOf(data.id) > -1;
  }

  isOpen() {
    const { data, opened } = this.props;
    return opened.indexOf(data.id) > -1;
  }

  onClickZoom(e, theme) {
    e.preventDefault();
    this.props.actions.onZoomTheme(theme);
  }

  render() {
    const {
      i,
      parent,
      record,
      data,
      layers,
      config,
      deep,
      opened,
      checked,
      radioName,
      items,
      disabled,
      olmap,
      editNode,
      actions,
      core
    } = this.props;
    const { detailsOpen } = this.state;

    if (data.filtered) return null;

    // Check theme min/max scale visibility
    const onScale = actions.isThemeOnScale(olmap, data);

    // Check if is group
    const isGroup = data.type === 'GROUP';

    // Find node children
    const nodeChildren = (data.children || [])
      .map(id => layers.find(l => l.id === id))
      .filter(i => !!i);

    // Check if is hidden
    const isHidden = data.hidden === true;

    // Check if has visible childrens
    const isChildrenVisible = isGroup && (!nodeChildren.length || nodeChildren.filter(child => !child.hidden).length > 0);

    // Is dragabble
    //const draggable = (config.draggable === false ? false : true) && this.state.isDraggable;
    const draggable = (config.draggable === false ? false : true) && this.props.isDraggable;

    // TOC item style (ie tr element)
    const configItemTocStyle = data.toc_style?.item_style
    let tocItemStyle = {}
    if (configItemTocStyle) {
      tocItemStyle = configItemTocStyle.reduce((o, key) => ({ ...o, [key.style]: key.value }), {})
    }

    // TOC group style (ie table element) Not the same of Group of themes
    const configGroupTocStyle = data.toc_style?.group_style
    let tocGroupStyle = { width: '100%' }
    if (configGroupTocStyle) {
      tocGroupStyle = configGroupTocStyle.reduce((o, key) => ({ ...o, [key.style]: key.value }), { width: '100%' })
    }

   // TOC text style ( label element)
   const configTextTocStyle = data.toc_style?.text_style
   let tocTextStyle = {}
   if (configTextTocStyle) {
    tocTextStyle = configTextTocStyle.reduce((o, key) => ({ ...o, [key.style]: key.value }), { width: '100%' })
   }

    // Render theme node
    return (
      <React.Fragment>
        <DraggableItem i={i}
          hidden={isHidden}
          parent={parent}
          action={actions.moveTheme}
          models={config.Models}
          onDragStart={this.props.onDragStart}
          id={data.id}
          draggable={draggable}>

          <div style={tocGroupStyle}>
            <div className="flex flex-row justify-content-between flex-wrap">

              <div className="flex flex-row col-12 pl-0 pr-0" style={tocItemStyle}>

                {isGroup && (
                  <div className="group-button">
                    <ActionIcon
                      variant="subtle" size="md" radius="xl" type="button"
                      style={!isChildrenVisible ? { visibility: "hidden" } : null}
                      title={this.props.t("showHideChildThemes", "Mostrar/esconder subtemas")}
                      aria-label={this.props.t("showHideChildThemes", "Mostrar/esconder subtemas")}
                      aria-expanded={this.isOpen()}
                      onClick={e => actions.open(e, data.id)}
                    >
                      {this.isOpen() ? <IconChevronDown /> : <IconChevronRight />}
                    </ActionIcon>
                  </div>
                )}

                <div>
                  {!radioName ? (
                    <Checkbox
                      size="md"
                      title={this.props.t("switchOnOffTheme", "Ligar/desligar tema")}
                      id={data.id}
                      checked={this.isChecked()}
                      onChange={e => actions.toggle(data.id, data)}
                      className={"toc-check" + (!isGroup ? " toc-leaf" : "")}
                    />
                  ) : (
                    <Radio
                      size="md"
                      title={this.props.t("switchOnOffTheme", "Ligar/desligar tema")}
                      id={data.id}
                      name={radioName}
                      checked={this.isChecked()}
                      onChange={e => actions.toggle(data.id, data, items)}
                      className={"toc-check" + (!isGroup ? " toc-leaf" : "")}
                    />
                  )}
                </div>

                <div className={(onScale ? "title" : "title outofscale") + (isGroup ? " title-grp" : "") + " flex-grow-1 pl-2 pt-0 pb-0"}>

                  <div className="flex flex-row justify-content-between">
                    <div>
                      {data.style_color ? <IconSquare style={{ color: `rgba(${data.style_color})` }} /> : null}
                      <label style={tocTextStyle} htmlFor={data.id} className={"label" + (isGroup ? " label-grp" : "") }>
                        {i18n.translateValue(data.title)}
                      </label>
                    </div>
                    <div>
                      <div className="buttons">
                        {data.show_details !== false ?
                          <ActionIcon
                            variant={detailsOpen ? "filled" : "subtle"} size="md" radius="xl" type="button"
                            title={this.props.t("showHideDetails", "Mostrar/esconder detalhes")}
                            aria-label={this.props.t("showHideDetails", "Mostrar/esconder detalhes")}
                            aria-pressed={detailsOpen}
                            onClick={e => this.setState({ ...this.state, detailsOpen: !detailsOpen })}
                          >
                            <IconCog />
                          </ActionIcon> : null}
                        {' '}
                        {data.bbox && data.show_zoom_extent !== false ? (
                          <ActionIcon
                            variant="subtle" size="md" radius="xl" type="button"
                            title={this.props.t("zoomTheme", "Enquadrar extensão do tema")}
                            aria-label={this.props.t("zoomTheme", "Enquadrar extensão do tema")}
                            onClick={e => this.onClickZoom(e, data)}
                          >
                            <IconArrowsToCenter />
                          </ActionIcon>
                        ) : null}
                      </div>
                    </div>
                  </div>

                </div>

              </div>

              {!data.system && (
                <div className={"theme-tools" + (detailsOpen ? "" : " hidden")}
                  onMouseEnter={(e) => this.props.setDraggable(false)}
                  onMouseLeave={(e) => this.props.setDraggable(true)} >

                  {core.renderComponents({
                    region: 'layer_tools',
                    props: { layer: data, actions, viewer: config.viewer, dispatch: config.dispatch, models: config.Models, mainMap: config.mainMap },
                    separator: " ",
                    parent: record
                  })}

                </div>
              )}

              {detailsOpen ? (
                <React.Fragment>
                  <div className="detail-container">
                    {core.renderComponents({
                      region: 'layer_tools_block',
                      props: { layer: data, actions, viewer: config.viewer, dispatch: config.dispatch, models: config.Models, mainMap: config.mainMap },
                      separator: " ",
                      parent: record
                    })}
                  </div>

                  <div className="detail-container">
                    {!!data.description &&
                      <div className="theme-description">{renderHtml(data.description)}</div>
                    }
                    <Legend viewer={config.viewer} tocConfig={record?.config_json} data={data} core={core} actions={actions} models={config.Models} />
                  </div>
                </React.Fragment>
              ) : null}

              {isGroup && this.isOpen() ? (
                <div className="col-12 p-0">
                    <Tree
                      id={data.id}
                      record={record}
                      items={nodeChildren}
                      layers={layers}
                      config={config}
                      core={core}
                      deep={deep + 1}
                      opened={opened}
                      exclusive={data.exclusive}
                      checked={checked}
                      actions={actions}
                      disabled={!this.isChecked() || disabled}
                      editNode={editNode}
                      olmap={olmap}
                      onDragStart={this.props.onDragStart}
                      isDraggable={this.props.isDraggable}
                      setDraggable={this.props.setDraggable}
                    />
                </div>
              ) : null}

            </div>

          </div>

        </DraggableItem>
      </React.Fragment>
    );
  }
}

export default withTranslation()(Node);
