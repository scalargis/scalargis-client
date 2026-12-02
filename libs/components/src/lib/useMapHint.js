import { useEffect } from 'react';
import Overlay from 'ol/Overlay';

import './map-hint.css';

/** Shows a cursor-following hint on the map for a few seconds while text is set. */
export default function useMapHint(mainMap, text, duration = 4000) {
  useEffect(() => {
    if (!mainMap || !text) return;

    const element = document.createElement('div');
    element.className = 'map-hint hidden';
    element.textContent = text;
    const overlay = new Overlay({ element, offset: [15, 0], positioning: 'center-left', stopEvent: false });
    mainMap.addOverlay(overlay);

    const onMove = (evt) => {
      if (evt.dragging) return;
      overlay.setPosition(evt.coordinate);
      element.classList.remove('hidden');
    };
    const onOut = () => element.classList.add('hidden');
    const viewport = mainMap.getViewport();

    const stop = () => {
      mainMap.un('pointermove', onMove);
      viewport.removeEventListener('mouseout', onOut);
      overlay.setPosition(undefined);
      mainMap.removeOverlay(overlay);
    };

    mainMap.on('pointermove', onMove);
    viewport.addEventListener('mouseout', onOut);
    const timer = setTimeout(stop, duration);

    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [mainMap, text, duration]);
}
