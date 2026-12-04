import React,  {useState, useEffect} from 'react'
import { useTranslation } from "react-i18next"
import { Transition } from '@mantine/core'
import { motionDurations } from '@scalargis/ui'
import classNames from 'classnames'
import {AppTopbar} from './AppTopbar'
import {AppTopbarEmbedded} from './AppTopbarEmbedded'
// Prime global CSS moved to app.jsx (shell) so the Prime→Mantine import
// order is owned in one place (Phase 1 CSS order rule).
import Script, {ScriptWithProps, ScriptHtml} from './Script'
import Style, {StyleHtml} from './Style'
import LoadingScreen from './LoadingScreen'
import EventManager from '../events/EventManager'
import AppNotification from './AppNotification'

function Layout(props) {

  const {
    mode,
    core,
    config,
    viewer,
    sidebar,
    notifications,
    onWrapperClick,
    onSidebarClick,
    onToggleMenu
  } = props;

  const { t } = useTranslation(["common", "custom"]);
	
  const { utils } = core;

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!config) return;
    if (!config.custom_style) setLoaded(true);
  }, [config]);

  const copyrightYear = new Date().getFullYear();
  let entityNameShort = import.meta.env.VITE_APP_ENTITY_NAME_ABREV;
  let entityName = import.meta.env.VITE_APP_ENTITY_NAME;
  let entityUrl = import.meta.env.VITE_APP_ENTITY_URL;

  if (viewer?.config_json?.entity?.name_short) entityNameShort = viewer.config_json.entity.name_short;
  if (viewer?.config_json?.entity?.name) entityName = viewer.config_json.entity.name;
  if (viewer?.config_json?.entity?.url)  entityUrl =viewer.config_json.entity.url;

  const showEntityInfo = viewer?.config_json?.entity_info_show === false ? false : true;
  const showLogoMobile = viewer?.config_json?.mobile_show_logo === false ? false : true;
  const showLogoEmbedded = viewer?.config_json?.embedded_show_logo === true ? true : false;
  const size = utils.useWindowSize();
  const showSidebarLogo = viewer.mobileMenuActive && showLogoMobile && size[0] <= 768;

  let wrapperClass = classNames('layout-wrapper', {
    'layout-overlay': viewer.layoutMode === 'overlay',
    'layout-static': viewer.layoutMode === 'static',
    'layout-static-sidebar-inactive': viewer.staticMenuInactive && viewer.layoutMode === 'static',
    'layout-overlay-sidebar-active': viewer.overlayMenuActive && viewer.layoutMode === 'overlay',
    'layout-mobile-sidebar-active': viewer.mobileMenuActive,
    'layout-mobile-sidebar-no-logo': viewer.mobileMenuActive && !showSidebarLogo,
    'layout-embedded-sidebar-no-logo': mode === 'embedded' && !showLogoEmbedded
  }, config?.config_json?.layout_class || config?.layout_class);

  if (mode === 'embedded') {
    wrapperClass = classNames('layout-wrapper', {
      'layout-overlay': viewer.layoutMode === 'overlay',
      'layout-static': viewer.layoutMode === 'static',
      'layout-embedded': true,
      'layout-static-sidebar-inactive': viewer.staticMenuInactive && viewer.layoutMode === 'static',
      'layout-overlay-sidebar-active': viewer.overlayMenuActive && viewer.layoutMode === 'overlay',
      'layout-mobile-sidebar-active': viewer.mobileMenuActive,
      'layout-embedded-sidebar-no-logo': mode === 'embedded' && !showLogoEmbedded
    }, config?.config_json?.layout_class || config?.layout_class);
  }

  const sidebarClassName = classNames("layout-sidebar", {
    'layout-sidebar-dark': viewer.layoutColorMode === 'dark',
    'layout-sidebar-light': viewer.layoutColorMode === 'light'
  });

  let logo = viewer.layoutColorMode === 'dark' ?
    utils.buildRelativeUrlPath('assets/images/logo-light.png') :
    utils.buildRelativeUrlPath('assets/images/logo.png')

  if (viewer.staticMenuInactive && viewer.layoutMode === 'static') {
    logo = utils.buildRelativeUrlPath('assets/images/logo-light.png');
  }

  if (config && config.img_logo) {
    logo = utils.buildRelativeUrlPath(config.img_logo);
  }

  if (config && config.img_logo_alt &&  viewer.staticMenuInactive && viewer.layoutMode === 'static') {
    logo = utils.buildRelativeUrlPath(config.img_logo_alt);
  }

  let title_logo = null;

  if (config && config.title_logo) {
    title_logo = config.title_logo;
  }
  if (config && config.config_json && config.config_json.title_logo)  {
    title_logo = config.config_json.title_logo;
  }

  //Translate title
  if (title_logo) {
    title_logo = t(title_logo, title_logo, {"ns": "custom"});
  }

  let topbarTitle = config?.config_json?.topbar_title || config?.topbar_title || null;

  if (topbarTitle && typeof topbarTitle === 'string') {
    topbarTitle = t(topbarTitle, topbarTitle, {"ns": "custom"});
  } else {
    topbarTitle = null;
  }

  const topbarTitleComponent = (size[0] > 768 && topbarTitle) ?
    <div className="layout-topbar-title" title={topbarTitle}><span>{topbarTitle}</span></div> : null

  const logoComponent = size[0] > 768 ? <div className="layout-logo">
      <h1><img src={logo} alt={config?.title || ''} /></h1>
      { title_logo ?
        <div dangerouslySetInnerHTML={{__html: title_logo }}></div> : null
      }
    </div> : null

  const entityInfoComponent = <React.Fragment>
    { (showEntityInfo && entityName) ? (
      entityUrl ? 
      <span className={ viewer?.config_json?.entity_info_hidden_mobile === true ? "footer-text footer-text-hidden-mobile" : "footer-text"}>&copy; {copyrightYear} <a href={entityUrl} target="_blank" rel="noopener noreferrer" title={entityName}>{size[0] > 870 ? entityName : entityNameShort}</a></span>  
      : <span className={ viewer?.config_json?.entity_info_hidden_mobile === true ? "footer-text footer-text-hidden-mobile" : "footer-text"}>&copy; {copyrightYear} {size[0] > 870 ? entityName : entityNameShort}</span>
    ) : <span>&nbsp;</span>}
  </React.Fragment>

  return (
    <div className={wrapperClass} onClick={onWrapperClick}>

        <EventManager
          mainMap={props.mainOlMap}
          viewer={props.viewer}
          core={props.core}
          dispatch={props.dispatch}
        />

        <AppNotification
          notifications={props.notifications}
          filterGroups={[]}
        />

        { loaded && mode != 'embedded'&& <AppTopbar onToggleMenu={onToggleMenu} logo={logoComponent} title={topbarTitleComponent} regionComponents={props.topbarRight} /> }
        { loaded && mode == 'embedded'&& <AppTopbarEmbedded onToggleMenu={onToggleMenu} logo={logoComponent} regionComponents={props.topbarRight} /> }

        <div ref={(el) => sidebar.current = el} 
          className={sidebarClassName} 
          onClick={onSidebarClick}
          style={{ width: viewer.mobileMenuActive && size[0] <= 768 ? size[0] : null }}
          >
            { showSidebarLogo &&
            <div className="layout-logo">
                { title_logo ?
                  <div dangerouslySetInnerHTML={{__html: title_logo }}></div> : null
                }
                <h1><img src={logo} alt={config?.title || ''} /></h1>
            </div>
            }

            { props.mainMenu }

        </div>

        <div className="layout-main">
            { props.children }
        </div>

        { loaded && <div className="layout-footer">
            <div className="footer-left">
              {entityInfoComponent}
              <div>
                { props.footerLeft }
              </div>
            </div>
            <div className="footer-right">
                { props.footerRight }
            </div>
        </div> }

        <div className="layout-mask"></div>

        {/* mounted from the first render, so there is no enter animation —
            only the exit fade over the ready map (pace: central motion
            tokens; both reduced-motion paths make it effectively instant). */}
        <Transition mounted={!loaded} transition="fade" duration={motionDurations.normal}>
          {(transitionStyle) => <LoadingScreen style={transitionStyle} />}
        </Transition>

        { (config && config.scripts) ? config.scripts.map((k, i) => {
            if (typeof k === 'object' && k !== null) {
              return <ScriptWithProps key={i} {...k} />
            } else {
              return <Script key={i} src={k} async={false} />
            }
          }) : null
        }
        { (config && config.styles) ? config.styles.map((k, i) => <Style key={i} src={k} async={false} />) : null }
        
        { (config && config.custom_style) ? <StyleHtml style={config.custom_style} 
            onLoaded={()=>{setTimeout(()=>setLoaded(true), 500);}} /> : null }
        { (config && config.custom_script) ? <ScriptHtml code={config.custom_script} /> : null }

    </div>
  );
}

export default Layout;
