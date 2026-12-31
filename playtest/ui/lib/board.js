/**
 * Map engine keys (vertex / edge / hex) to on-screen points and tap them the
 * way a thumb would: touchscreen taps at the rendered position.
 *
 * Coordinates come from the client's own hex math, so a tap lands exactly
 * where the PWA draws the target.
 */

import { vertexPixel, edgeEndpoints, hexToPixel, parseVertexKey, parseEdgeKey, HEX } from '../../../client/src/lib/hex-math.js';

/** SVG user-space point → viewport CSS px, scrolling the board into view first. */
export async function toScreen(page, ux, uy) {
  return page.evaluate(
    async ({ ux, uy }) => {
      const svg = document.querySelector('svg[aria-label="Catan board"]');
      if (!svg) return null;
      const pt = svg.createSVGPoint();
      pt.x = ux;
      pt.y = uy;
      // The tappable band: below the sticky header, above any fixed bottom bar.
      const band = () => {
        const header = document.querySelector('header');
        const top = (header ? header.getBoundingClientRect().bottom : 0) + 12;
        let bottom = window.innerHeight;
        for (const el of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(el);
          if (cs.position !== 'fixed' || cs.pointerEvents === 'none') continue;
          const r = el.getBoundingClientRect();
          if (r.height > 0 && r.height < window.innerHeight * 0.5 && r.top > window.innerHeight * 0.5) bottom = Math.min(bottom, r.top);
        }
        return { top, bottom: bottom - 12 };
      };
      // A turn transition changes panel height, then ResizeObserver updates
      // the camera's viewBox. Wait for the rendered point to settle across
      // two frames before firing the actual touchscreen tap.
      let p, b, last, stable=0;
      for(let i=0;i<12;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        p=pt.matrixTransform(svg.getScreenCTM());
        b=band();
        if(p.y<b.top||p.y>b.bottom){
          const delta=p.y-(b.top+b.bottom)/2;
          const shell=svg.closest('.islands-shell');
          if(shell&&shell.scrollHeight>shell.clientHeight)shell.scrollBy(0,delta);
          else window.scrollBy(0,delta);
        }
        if(last&&Math.hypot(last.x-p.x,last.y-p.y)<.15)stable++;
        else stable=0;
        last=p;
        if(stable>=2&&p.y>=b.top&&p.y<=b.bottom)break;
      }
      p=pt.matrixTransform(svg.getScreenCTM());b=band();
      const hit=document.elementFromPoint(p.x,p.y);
      return {
        x:p.x,y:p.y,clear:p.y>=b.top&&p.y<=b.bottom,
        hitBoard:svg.contains(hit),
        hit:hit?.closest('[data-vertex],[data-edge],[data-hex]')?.outerHTML.slice(0,160)??hit?.tagName,
      };
    },
    { ux, uy }
  );
}

async function tapAt(page, pt) {
  if (!pt) throw new Error('Board did not render a touchscreen point');
  if (!pt.clear || !pt.hitBoard) throw new Error('Board point obstructed: '+JSON.stringify(pt));
  await page.touchscreen.tap(pt.x, pt.y);
  return true;
}

export async function tapVertex(page, vKey) {
  const v = parseVertexKey(vKey);
  const p = vertexPixel(v.q, v.r, v.dir, HEX.SIZE);
  return tapAt(page, await toScreen(page, p.x, p.y));
}

export async function tapEdge(page, eKey) {
  const e = parseEdgeKey(eKey);
  const { a, b } = edgeEndpoints(e.q, e.r, e.dir, HEX.SIZE);
  return tapAt(page, await toScreen(page, (a.x + b.x) / 2, (a.y + b.y) / 2));
}

/**
 * Tap a hex. `where: 'token'` taps the number token at the centre (what most
 * people do); 'body' taps the open terrain between token and edge.
 */
export async function tapHex(page, hKey, where = 'token') {
  return tapAt(page, await hexPoint(page, hKey, where));
}

/** On-screen point of a hex's token ('token') or open terrain ('body'). */
export async function hexPoint(page, hKey, where = 'token') {
  const [q, r] = hKey.split(',').map(Number);
  const c = hexToPixel(q, r, HEX.SIZE);
  const dy = where === 'token' ? 0 : HEX.SIZE * 0.6;
  return toScreen(page, c.x, c.y + dy);
}

/** On-screen point of a corner (vertex key). */
export async function vertexPoint(page, vKey) {
  const v = parseVertexKey(vKey);
  const p = vertexPixel(v.q, v.r, v.dir, HEX.SIZE);
  return toScreen(page, p.x, p.y);
}
