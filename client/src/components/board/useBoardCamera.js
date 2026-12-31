import { useCallback, useEffect, useRef, useState } from 'react';

import { MAX_ZOOM, fitBounds, moveCamera, clamp } from '../../lib/board-camera.js';
export { MAX_ZOOM };
const point = e => ({ x: e.clientX, y: e.clientY });
const mid = (a,b) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2});
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function useBoardCamera(bounds, onTouchTap) {
  const svg = useRef(null), pointers = useRef(new Map()), dragged = useRef(false), start = useRef(null);
  const handledTouch=useRef(false);
  const [ratio, setRatio] = useState(bounds.width / bounds.height);
  const fit = fitBounds(bounds, ratio);
  const [state, setState] = useState(() => ({ zoom:1, cx:fit.cx, cy:fit.cy }));
  const camera = useRef(state);
  const apply = useCallback(next => { camera.current = next; setState(next); }, []);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const reset = useCallback(() => {
    const f = fitRef.current;
    apply({zoom:1,cx:f.cx,cy:f.cy});
  }, [apply]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const resize = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setRatio(r.width/r.height);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el); resize();
    return () => ro.disconnect();
  }, []);
  useEffect(reset, [bounds.x, bounds.y, bounds.width, bounds.height, reset]);

  const change = useCallback((factor, at) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r?.width || !r.height) return;
    const p = at ?? {x:r.left+r.width/2,y:r.top+r.height/2};
    apply(moveCamera(camera.current,fitRef.current,r,p,p,camera.current.zoom*factor));
  }, [apply]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // A wheel over the map zooms only the map, not the whole interface.
    const onWheel = e => { e.preventDefault(); change(Math.exp(-e.deltaY * .002),point(e)); };
    el.addEventListener('wheel',onWheel,{passive:false});
    return () => el.removeEventListener('wheel',onWheel);
  }, [change]);

  const down = e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const ps = pointers.current;
    if (!ps.size) { dragged.current = false; handledTouch.current=false; start.current = point(e); }
    ps.set(e.pointerId, point(e));
    if (ps.size > 1) dragged.current = true;
  };
  const move = e => {
    const ps = pointers.current, previous = ps.get(e.pointerId);
    if (!previous) return;
    const now = point(e), r = svg.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const other = [...ps].find(([id]) => id !== e.pointerId);
    if (other) {
      const p = other[1];
      dragged.current = true;
      apply(moveCamera(camera.current, fitRef.current, r, mid(previous,p),mid(now,p),camera.current.zoom*distance(now,p)/Math.max(1,distance(previous,p))));
    } else if (dragged.current || distance(now,start.current ?? previous)>7) {
      dragged.current = true;
      apply(moveCamera(camera.current,fitRef.current,r,previous,now,camera.current.zoom));
    }
    if (dragged.current && !svg.current.hasPointerCapture(e.pointerId)) {
      try { svg.current.setPointerCapture(e.pointerId); } catch {}
    }
    ps.set(e.pointerId,now);
  };
  const up = e => {
    const ps=pointers.current;
    const isTap=e.pointerType==='touch'&&ps.size===1&&ps.has(e.pointerId)&&!dragged.current&&distance(point(e),start.current??point(e))<=7;
    ps.delete(e.pointerId);
    // Mobile WebKit may drop the synthetic click after SVG compositing or
    // target updates. Act directly on a completed short touch. The next
    // compatibility click is swallowed so a selection cannot toggle twice.
    if(isTap&&onTouchTap)handledTouch.current=onTouchTap(e.target)===true;
  };
  const cancel = e => { pointers.current.delete(e.pointerId); dragged.current = true; };
  const click = e => {
    if (dragged.current || handledTouch.current) { e.preventDefault(); e.stopPropagation(); handledTouch.current=false; }
  };
  const width = fit.width/state.zoom, height = fit.height/state.zoom;
  // Clamp after an orientation/size change without resetting the zoom.
  const cx = clamp(state.cx,fit.cx-(fit.width-width)/2,fit.cx+(fit.width-width)/2);
  const cy = clamp(state.cy,fit.cy-(fit.height-height)/2,fit.cy+(fit.height-height)/2);
  camera.current = {...state,cx,cy};
  return {svg, zoom:state.zoom, viewBox:`${cx-width/2} ${cy-height/2} ${width} ${height}`, change, reset,
    handlers:{onPointerDown:down,onPointerMove:move,onPointerUp:up,onPointerCancel:cancel,onPointerLeave:e=>{if(e.pointerType==='mouse'&&!svg.current?.hasPointerCapture(e.pointerId))up(e);},onClickCapture:click}};
}
