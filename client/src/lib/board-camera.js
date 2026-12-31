export const MAX_ZOOM = 3.5;
export function fitBounds(bounds, ratio) {
  const width = Math.max(bounds.width, bounds.height * ratio);
  return { width, height: width / ratio, cx: bounds.x + bounds.width / 2, cy: bounds.y + bounds.height / 2 };
}
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export function moveCamera(camera, fit, rect, from, to, zoom) {
  zoom = clamp(zoom, 1, MAX_ZOOM);
  const ux = fit.width / camera.zoom / rect.width;
  const uy = fit.height / camera.zoom / rect.height;
  const x = camera.cx + (from.x - rect.left - rect.width / 2) * ux;
  const y = camera.cy + (from.y - rect.top - rect.height / 2) * uy;
  const width = fit.width / zoom, height = fit.height / zoom;
  return {
    zoom,
    cx: clamp(x - (to.x - rect.left - rect.width / 2) * width / rect.width, fit.cx - (fit.width - width) / 2, fit.cx + (fit.width - width) / 2),
    cy: clamp(y - (to.y - rect.top - rect.height / 2) * height / rect.height, fit.cy - (fit.height - height) / 2, fit.cy + (fit.height - height) / 2),
  };
}
