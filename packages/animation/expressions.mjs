// Coordinates are in the material rest frame of kitten.neutral.1.
const pct = (name, label, min = 0, max = 100, start = 0) => [name, label, min, max, 1, start, '%']
export const faceGroups = {
  eyes: [
    '眼形',
    [
      pct('independent', '眼形独立度'),
      pct('blink', '双眼眨眼'),
      pct('squint', '圆眼压扁'),
      pct('oval', '大眼拉长'),
      pct('round', '眼眶圆度'),
      pct('level', '眼眶高度', -100),
      pct('spacing', '眼距', -100),
      pct('gap', '闭眼内角间距'),
      pct('spread', '眼白大小', -40, 28),
      pct('blank', '空白眼'),
      pct('lid', '上眼皮'),
      pct('angle', '眼皮斜度', -100),
      pct('arc', '闭眼弧度', -100),
      pct('light', '闭眼亮度'),
      pct('tight', '挤眼'),
      pct('corners', '眼睑圆角'),
      pct('span', '扁眼横向展开', -18, 18)
    ]
  ],
  gaze: [
    '瞳孔',
    [
      pct('x', '左右注视', -100),
      pct('y', '上下注视', -100),
      pct('size', '瞳孔大小', 8, 135, 100),
      pct('wide', '瞳孔宽度', 25, 130, 100),
      pct('shine', '高光大小'),
      ['tilt', '瞳孔角度', -75, 75]
    ]
  ],
  mouth: [
    '嘴型',
    [
      pct('follow', '跟随头部'),
      pct('open', '张嘴'),
      pct('wide', '嘴宽', 45, 165, 100),
      pct('curve', '嘴角弧度', -100),
      pct('lift', '嘴部高度', -100),
      pct('slide', '贴地时上移'),
      pct('tongue', '舌面'),
      pct('round', '嘴型圆度'),
      pct('fangs', '露出小虎牙'),
      pct('invert', '倒三角'),
      pct('point', '嘴尖收拢'),
      pct('stretch', '嘴型拉长', -60, 100),
      pct('dimple', '嘴角波纹')
    ]
  ],
  eyeL: [
    '左眼',
    [
      pct('blink', '左眼眨眼'),
      pct('lid', '左眼上睑'),
      pct('x', '左瞳左右', -100),
      pct('y', '左瞳上下', -100),
      pct('size', '左瞳缩放', 30, 135, 100),
      pct('tear', '左眼泪滴')
    ]
  ],
  eyeR: [
    '右眼',
    [
      pct('blink', '右眼眨眼'),
      pct('lid', '右眼上睑'),
      pct('x', '右瞳左右', -100),
      pct('y', '右瞳上下', -100),
      pct('size', '右瞳缩放', 30, 135, 100),
      pct('tear', '右眼泪滴')
    ]
  ],
  accents: [
    '特殊表情',
    [
      pct('stars', '星星眼'),
      pct('scale', '星芒大小', 40, 140, 100),
      ['turn', '星芒旋转', -90, 90],
      pct('patch', '额头贴布'),
      pct('height', '闭眼线高度', -100),
      pct('patchSide', '贴布横移', -100),
      pct('patchLevel', '贴布高度', -100),
      ['patchTurn', '贴布角度', -90, 90],
      pct('patchSize', '贴布大小', 55, 135, 100)
    ]
  ]
}
export const faceIds = Object.keys(faceGroups)
export const facial = k => Object.hasOwn(faceGroups, k.split('.')[0])
export const faceRest = Object.fromEntries(
  Object.entries(faceGroups).flatMap(([g, [, fields]]) =>
    fields.map(([k, , , , , v = 0]) => [g + '.' + k, v])
  )
)
export const looks = {
  睁眼: {},
  眨眼: { 'eyes.blink': 100, 'eyes.arc': 38 },
  眯眼: { 'eyes.lid': 42, 'eyes.angle': -56, 'gaze.y': 8 },
  挤眼: { 'eyes.blink': 100, 'eyes.light': 100, 'eyes.tight': 100, 'accents.height': -45 },
  困倦: { 'eyes.lid': 49, 'eyes.angle': 35, 'gaze.y': -14 },
  睡着: { 'eyes.blink': 100, 'eyes.arc': -38, 'eyes.light': 88, 'accents.height': -29, 'mouth.invert': 100 },
  哈欠: {
    'eyes.blink': 100,
    'eyes.light': 92,
    'eyes.arc': 38,
    'accents.height': 61,
    'mouth.open': 100,
    'mouth.tongue': 100,
    'mouth.curve': 82
  },
  星星眼: { 'accents.stars': 100, 'mouth.wide': 155, 'mouth.open': 9, 'gaze.y': 5 },
  单眨: { 'eyeR.blink': 100, 'eyes.arc': 54, 'gaze.x': 18 }
}
export function look(name) {
  return { ...faceRest, ...looks[name] }
}
