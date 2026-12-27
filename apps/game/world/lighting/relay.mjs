// Notes a shader leaves for the last step of nightfall.mjs: the pigment of the
// surface, its place and normal, and light of its own that no night dims.
// A shader that knows more may also say how open the place is (0 in a joint
// between two boards), how much of it carries a film of water or glaze, and
// how rough that film is: the mean square of its slopes. The angle is left to
// lampShine() in lamps.mjs. Who says nothing is matt.
export const relayGLSL = `
 #ifndef LAMP_RELAY
 #define LAMP_RELAY
 vec3 lampDye=vec3(0.),lampSpot=vec3(0.),lampOwn=vec3(0.),lampFace=vec3(0.,1.,0.);
 float lampFog=0.,lampKnown=0.,lampNook=1.,lampGloss=0.,lampRough=.04;
 #endif
`
