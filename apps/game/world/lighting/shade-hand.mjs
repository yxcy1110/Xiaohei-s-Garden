// Sun shadows on a phone. Every lit pixel of every material asks the shadow
// map, and three answers with seventeen reads. Four are enough when they sit
// on a fixed lattice of the map and are blended by the place between them: the
// edge is a smooth ramp, about as wide as before. The lattice widens with the
// map, so a sharper map gives a truer outline and not a harder one. The sun has
// to move by whole cells (see atmosphere.mjs), or every step of the kitten
// would make the outlines crawl.
const from = '#if defined( SHADOWMAP_TYPE_PCF )\n',
  to = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'
export const latticeGap = size => Math.max(2, Math.floor(size / 400 + 0.5))
export const latticeGLSL = `
			float gap = max( 2.0, floor( shadowMapSize.x / 400.0 + 0.5 ) );
			vec2 seat = ( shadowCoord.xy * shadowMapSize - 0.5 ) / gap;
			vec2 cell = floor( seat );
			vec2 part = seat - cell;
			part *= part * ( 3.0 - 2.0 * part );
			vec4 four = ( vec4( cell, cell + 1.0 ) * gap + 0.5 ) / shadowMapSize.xyxy;
			shadow = mix(
				mix( texture2DCompare( shadowMap, four.xy, shadowCoord.z ), texture2DCompare( shadowMap, four.zy, shadowCoord.z ), part.x ),
				mix( texture2DCompare( shadowMap, four.xw, shadowCoord.z ), texture2DCompare( shadowMap, four.zw, shadowCoord.z ), part.x ),
				part.y );
		`
// The two actors keep all seventeen reads. They fill a small part of the
// picture, and it is on a round black head that a coarse edge would show.
export function latticeShadows(chunk) {
  const a = chunk.indexOf(from),
    b = chunk.indexOf(to)
  if (a < 0 || b < a) throw Error('Three 的阴影取样代码已变，请核对 shade-hand.mjs')
  const start = a + from.length
  return `${chunk.slice(0, start)}#ifdef LAMP_FUR\n${chunk.slice(start, b)}\n#else\n${latticeGLSL}\n#endif\n${chunk.slice(b)}`
}
