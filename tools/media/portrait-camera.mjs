// Static library posters get a dedicated orthographic gate, without changing
// the actual camera curves or affecting the side-by-side reference viewer.
export function portraitCamera(camera, pose, positions, aspect, coverage = 0.73) {
  const onShot = !!camera.gate
  const yaw = camera.yaw - (onShot ? 0 : pose['shot.turn'])
  const elev = camera.elev - (onShot ? 0 : pose['shot.tilt'])
  const a = ((yaw + pose['shot.turn']) * Math.PI) / 180
  const b = ((elev + pose['shot.tilt']) * Math.PI) / 180
  const sx = Math.cos(a),
    sz = -Math.sin(a),
    ux = sz * Math.sin(b),
    uy = Math.cos(b),
    uz = -sx * Math.sin(b)
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] - pose['travel.side'],
      y = positions[i + 1] - 1.28,
      z = positions[i + 2] + 0.21 - pose['travel.forward']
    const h = sx * x + sz * z,
      v = ux * x + uy * y + uz * z
    left = Math.min(left, h)
    right = Math.max(right, h)
    bottom = Math.min(bottom, v)
    top = Math.max(top, v)
  }
  const span = Math.max(top - bottom, (right - left) / aspect) / coverage
  const dx = (-50 * (left + right)) / (span * aspect) - pose['shot.x']
  const dy = (50 * (bottom + top)) / span - pose['shot.y']
  return {
    yaw,
    elev,
    zoom: 1,
    gate: { aspect, span: (span * pose['shot.scale']) / 100, dx, dy, safe: false }
  }
}
