// Keep model identifiers in the simulation. Only its display labels change.
const labels = {
  站姿与软体测试: 'Pose & Soft Body',
  小猫母模: 'Character',
  模型显示: 'Display mode',
  外观: 'Skin',
  白模: 'Clay',
  网格: 'Wire',
  受力点: 'Nodes',
  '同步查看正面、侧面和背面': 'Show front, side and back together',
  三视图: '3 views',
  '重置视角与形变 (R)': 'Reset view and deformation (R)',
  重置: 'Reset',
  '实时三维小猫。拖动小猫进行按压测试，拖动空白区域切换视角':
    'Drag the kitten to press it. Drag the background to orbit.',
  '正在载入中性站姿…': 'Loading the neutral pose…',
  初始: 'Home',
  正面: 'Front',
  侧面: 'Side',
  背面: 'Back',
  俯视: 'Top',
  观察角度: 'Camera angle',
  自动旋转: 'Auto orbit',
  转一转: 'Orbit',
  缩小: 'Zoom out',
  放大: 'Zoom in',
  施力测试: 'Pressure tests',
  按头顶: 'Press head',
  拨耳朵: 'Flick ear',
  推肚子: 'Push belly',
  摆尾巴: 'Swing tail',
  柔软度: 'Softness',
  拖动小猫试手感: 'Drag the kitten',
  拖动空白处旋转: 'Drag outside to orbit',
  滚轮或双指缩放: 'Scroll or pinch',
  三个视角同步: 'Views in sync',
  '白模  ·  检查曲面起伏': 'Clay · Inspect surface detail',
  '4,395 个控制点  ·  4,393 个四边面': '4,395 control points · 4,393 quads',
  '905 个受力点  ·  3,804 个四面体': '905 nodes · 3,804 tetrahedra',
  '拉动幅度过大，已恢复站姿': 'Drag limit reached. Pose reset.',
  腹部: 'Belly',
  头部: 'Head',
  左耳: 'Left ear',
  右耳: 'Right ear',
  尾巴: 'Tail',
  左前爪: 'Front left',
  右前爪: 'Front right',
  左后爪: 'Hind left',
  右后爪: 'Hind right',
  回弹中: 'Rebounding'
}

export function translateStand(text) {
  if (Object.hasOwn(labels, text)) return labels[text]
  if (text.startsWith('未能打开预览')) return 'Preview unavailable. Use a browser that supports WebGL 2.'
  return text.replace(
    /^(.+?)\s*·\s*体积 ([\d.]+%)$/,
    (_, part, volume) => labels[part] + ' · Volume ' + volume
  )
}
