// The script of the two garden films, at 24 fps. Plain data: `director.mjs`
// plays a chapter in the real simulation, `film.mjs` takes the pictures.
//
//   spot, example       where it begins, or a built-in take of the K menu
//   weather season time wind style buddy      the day it is
//   life                {seed, needs, auto, coin, coins}: a visit as the page opens
//                       one, where the kitten has a mind of its own unless auto is
//                       false. Without it the kitten waits to be led.
//   lead, cue           frames, then a condition, that pass before the first
//                       picture. Actions are never cut into halfway.
//   events              [frame, recorder event, …]. A frame below zero belongs to
//                       the lead. `toss` throws a thing from [ahead, left, up] of
//                       the kitten, through the same door as the player.
//   moves               [frame, heading in degrees, 0 stand 0.5 slow 1 walk 2 run]
//   lens, end, path     [yaw, pitch, distance, lift], still or eased from row to row
//   raise               [lift, up from, until, down from, until]
//   beats               [frame, fact] that must come true within half a second
//   look                further frames worth a picture in the timetable
const at = (x, z, yaw) => ({ x: x / 3.24, z: z / 3.24, yaw })

const garden = [
  // ---- morning -------------------------------------------------------------
  {
    id: '溪畔小院',
    count: 150,
    spot: 0,
    life: { seed: 5 },
    path: [
      [0, -55, 27, 323],
      [80, -48, 24.5, 270],
      [149, -40, 13, 13]
    ],
    beats: [[33, '动作 跳跃']],
    look: [80, 115]
  },
  {
    id: '初次见面',
    count: 90,
    spot: 0,
    lens: [-54, 14, 7.2],
    end: [-76, 9, 5.65],
    events: [
      [9, 'face', '好奇'],
      [27, 'face', '眨眼'],
      [44, 'face', '委屈'],
      [77, 'face', '自然']
    ],
    look: [20, 55]
  },
  {
    id: '拨开晨雾',
    count: 116,
    spot: at(-58, 44, -1.9),
    weather: '晨雾',
    lens: [-30, 13, 13],
    end: [-62, 11, 9],
    moves: [
      [4, -120, 1],
      [20, -118, 2],
      [62, -100, 1],
      [88, 0, 0]
    ],
    beats: [
      [22, '动作 疾跑'],
      [91, '动作 站立']
    ],
    look: [50]
  },
  {
    id: '跨过石桥',
    count: 156,
    lead: 30,
    spot: 5,
    life: { seed: 2 },
    lens: [20, 14, 12],
    end: [-8, 12, 9.5],
    beats: [
      [3, '动作 行走'],
      [65, '环境 到桥顶']
    ],
    look: [35, 110]
  },
  {
    id: '花间停步',
    count: 118,
    lead: 88,
    spot: at(-9, 80, -2),
    season: '春',
    life: { seed: 5 },
    lens: [-120, 14, 8.4],
    end: [-150, 10, 6.6],
    beats: [[39, '动作 闻闻']],
    look: [62, 90]
  },
  {
    id: '草坡追风',
    count: 120,
    example: 0,
    lens: [-67, 10, 7.26, 0.26],
    end: [-22, 13, 7.55, 0.21],
    beats: [
      [31, '动作 疾跑'],
      [48, '动作 跳跃'],
      [97, '动作 站立']
    ],
    look: [40, 80]
  },
  {
    id: '溪边喝水',
    count: 94,
    spot: 4,
    season: '春',
    lens: [234, 11, 7.6, -0.24],
    end: [192, 8, 7, -0.2],
    events: [[-1, 'life', '喝水']],
    lead: 1,
    cue: { act: '喝水' },
    beats: [
      [0, '动作 喝水'],
      [88, '动作 站立']
    ],
    look: [45]
  },
  {
    id: '莲池戏水',
    count: 144,
    example: 1,
    lens: [37, 13, 6.89, -0.29],
    end: [61, 9, 6.78, -0.23],
    beats: [
      [0, '动作 游泳'],
      [120, '动作 行走']
    ],
    look: [48, 96]
  },
  {
    id: '桥洞下',
    count: 98,
    spot: { x: 0.0, z: 1.234567901234568, y: -0.4, yaw: Math.PI / 2 },
    style: '澄光',
    lens: [90, 7, 8.44, -0.22],
    moves: [[0, 90, 2]],
    events: [[25, 'act', '跳跃']],
    beats: [[0, '动作 游泳']],
    look: [32, 64]
  },
  {
    id: '连跃叠石',
    count: 96,
    example: 2,
    lens: [20, 17, 8.33, 0.08],
    end: [13, 11, 7.73, 0.024],
    beats: [
      [14, '动作 跳跃'],
      [34, '动作 跳跃'],
      [55, '动作 跳跃'],
      [65, '动作 坐下']
    ],
    look: [32, 64]
  },
  {
    id: '翻个身',
    count: 94,
    spot: { x: 13.4, z: 16.45, yaw: -1.71 },
    lens: [-90, 14, 7.58, -0.34],
    end: [-60, 9, 6.44, -0.28],
    events: [
      [11, 'act', '右翻滚'],
      [75, 'face', '开心']
    ],
    beats: [
      [11, '动作 右翻滚'],
      [63, '动作 站立']
    ],
    look: [35, 60]
  },
  {
    id: '睡前踩奶',
    count: 196,
    lead: 22,
    spot: at(22, 62, -0.4),
    life: { seed: 1, needs: { energy: 0.2, thirst: 0.1, hunger: 0.1, play: 0.3 } },
    // Round to where one paw can be told from the other.
    path: [
      [0, -8, 13, 8],
      [56, -43, 9, 6.1],
      [126, -46, 9, 6.1],
      [195, -34, 11, 6.7]
    ],
    beats: [
      [11, '动作 踩奶'],
      [135, '动作 入睡'],
      [175, '动作 熟睡']
    ],
    look: [40, 60, 100]
  },
  // ---- rain ----------------------------------------------------------------
  {
    id: '雨来躲檐',
    count: 118,
    spot: at(4.5, -52.6, -0.45),
    life: { seed: 4 },
    cue: { task: '散步' },
    events: [[8, 'weather', { preset: '山雨' }]],
    lens: [26, 15, 12],
    end: [12, 11, 8.6],
    beats: [
      [16, '环境 下雨'],
      [39, '动作 疾跑'],
      [92, '动作 站立']
    ],
    look: [60]
  },
  {
    id: '桥上听雨',
    count: 146,
    example: 3,
    lens: [175, 13, 8.21, 0.12],
    end: [151, 10, 6.27, 0.06],
    beats: [
      [57, '环境 到桥顶'],
      [92, '动作 坐下'],
      [118, '环境 雨停']
    ],
    look: [50, 100]
  },
  {
    id: '院里开饭',
    count: 84,
    spot: 5,
    weather: '夕照',
    season: '秋',
    lens: [-8, 8, 6.47, -0.34],
    end: [31, 12, 5.96, -0.31],
    events: [[-1, 'life', '进食']],
    lead: 1,
    cue: { act: '进食' },
    beats: [
      [0, '动作 进食'],
      [77, '动作 站立']
    ],
    look: [42]
  },
  {
    id: '檐下伸腰',
    count: 118,
    spot: { x: 2.21, z: -16.23, yaw: -0.21 },
    lens: [-19, 15, 6.92, -0.16],
    end: [7, 11, 6.53, -0.12],
    events: [
      [10, 'act', '伸腰'],
      [96, 'face', '星星眼']
    ],
    beats: [
      [10, '动作 伸腰'],
      [72, '动作 站立']
    ],
    look: [40, 104]
  },
  // ---- dusk and night --------------------------------------------------------
  {
    id: '黄昏点灯',
    count: 130,
    lead: 24,
    spot: at(12, -62, -0.3),
    life: { seed: 5, auto: false },
    events: [[-20, 'weather', { time: '黄昏' }]],
    lens: [16, 14, 14],
    end: [4, 11, 8.8],
    moves: [
      [8, -18, 1],
      [84, 0, 0]
    ],
    beats: [[64, '环境 点灯']],
    look: [30, 90, 112]
  },
  {
    id: '夏夜萤火',
    count: 112,
    lead: 24,
    spot: at(-9, 80, -2),
    time: '夜晚',
    life: { seed: 3 },
    path: [
      [0, 16, 18, 18],
      [46, 12, 14, 12],
      [111, 4, 11, 8.8]
    ],
    beats: [
      [37, '动作 扑蝶'],
      [69, '动作 站立']
    ],
    look: [18, 90]
  },
  // ---- the seasons -----------------------------------------------------------
  {
    id: '秋叶随风',
    count: 108,
    spot: at(8, 101, -1.57),
    weather: '金秋',
    wind: 0.6,
    lens: [-50, 11, 10],
    end: [-78, 9, 7.6],
    moves: [
      [6, -90, 2],
      [70, -100, 1],
      [84, 0, 0]
    ],
    beats: [
      [13, '环境 卷叶'],
      [88, '动作 站立']
    ],
    look: [40]
  },
  {
    id: '水上漂叶',
    count: 110,
    spot: 8,
    weather: '金秋',
    lens: [100, 15, 9],
    end: [70, 11, 7.6],
    moves: [
      [0, 60, 1],
      [60, 20, 1]
    ],
    beats: [[0, '动作 游泳']],
    look: [40, 75]
  },
  {
    id: '岸边薄冰',
    count: 152,
    spot: at(-46, 41, 3.1),
    weather: '初雪',
    wind: 0.6,
    lens: [150, 21, 11.4],
    end: [116, 15, 8.6],
    moves: [
      [14, 178, 0.5],
      [96, 96, 1],
      [128, 0, 0]
    ],
    beats: [
      [26, '环境 裂冰'],
      [132, '动作 站立']
    ],
    look: [60, 96]
  },
  {
    id: '枫枝落雪',
    count: 62,
    spot: at(-38, 80, 2.6),
    weather: '初雪',
    wind: 0.6,
    lens: [201, 10, 11.46, 0.33],
    end: [219, 8, 9.49, 0.29],
    events: [[12, 'act', '跳跃']],
    beats: [
      [12, '动作 跳跃'],
      [43, '动作 站立']
    ],
    look: [22, 40]
  },
  // ---- paper and evening -------------------------------------------------------
  {
    id: '四种画法',
    count: 132,
    spot: 0,
    lens: [-46, 10, 7.01, 0.11],
    end: [-66, 13, 6.83, 0.04],
    buddy: '头顶',
    events: [
      [0, 'style', '澄光'],
      [33, 'style', '夏日手绘'],
      [66, 'style', '赛璐璐'],
      [99, 'style', '水彩']
    ],
    look: [20, 50, 85]
  },
  {
    id: '夕阳小憩',
    count: 196,
    example: 5,
    lens: [-26, 10, 6.81, 0.025],
    end: [-51, 12, 5.63, -0.49],
    raise: [[0.3, 35, 57, 89, 104]],
    beats: [
      [9, '动作 坐下'],
      [122, '动作 入睡'],
      [162, '动作 熟睡']
    ],
    look: [65, 130]
  }
]

// Open grass, and the flagstones before the door. Both look at the lens.
const lawn = at(4, 72, -0.35),
  yard = at(10, -61, -0.25),
  keen = { play: 0.9, thirst: 0.1 }
const play = [
  {
    // Never seen before: it feels the thing twice before it bats at it.
    id: '轻轻探爪',
    count: 268,
    spot: lawn,
    life: { seed: 8, needs: { ...keen, hunger: 0.2 } },
    path: [
      [0, 14, 13, 9.4],
      [124, -34, 10, 6.6],
      [200, -38, 9, 6.4],
      [267, -26, 11, 7.4]
    ],
    events: [[4, 'toss', '纸团', [2.4, 1.2], [2.2, 4.2, 1.5], 0.3]],
    beats: [
      [17, '接触 察觉'],
      [25, '动作 歪头'],
      [133, '动作 探爪'],
      [155, '接触 碰一碰'],
      [171, '接触 碰一碰'],
      [241, '动作 拨球'],
      [252, '接触 拨开']
    ],
    look: [60, 105, 215]
  },
  {
    // The first ball is played with and taken back before the first picture.
    // By now the kitten knows paper, and bats at once.
    id: '一团纸',
    count: 244,
    lead: 397,
    spot: lawn,
    life: { seed: 20, needs: { ...keen, hunger: 0.2 } },
    lens: [62, 14, 10],
    end: [14, 11, 7.4],
    events: [
      [-393, 'toss', '纸团', [3.6, 0.9], [2.2, 4.2, 1.5], 0.3],
      [-16, 'offer', { kind: '纸团', id: 1, back: true, x: 0, y: 0, z: 0 }],
      [4, 'toss', '纸团', [2.6, 0.6], [2.2, 4.2, 1.5], 0.3]
    ],
    beats: [
      [20, '接触 察觉'],
      [32, '动作 歪头'],
      [146, '动作 拨球'],
      [157, '接触 拨开'],
      [218, '动作 拨球'],
      [229, '接触 拨开']
    ],
    look: [60, 110, 185]
  },
  {
    id: '发现鱼干',
    count: 236,
    spot: yard,
    life: { seed: 5, needs: { hunger: 0.55, play: 0.6, thirst: 0.1 } },
    lens: [16, 13, 10],
    end: [-34, 9, 6.8],
    events: [[4, 'toss', '鱼干', [4.2, 0.4], [3, 4.4, 1.5], 0.3]],
    beats: [
      [26, '接触 察觉'],
      [33, '动作 雀跃'],
      [157, '动作 进食'],
      [205, '接触 吃完']
    ],
    look: [55, 120, 182]
  },
  {
    id: '响豆一跳',
    count: 184,
    spot: lawn,
    life: { seed: 5, needs: { play: 0.8, thirst: 0.1 } },
    lens: [22, 14, 9],
    end: [-14, 12, 9.6],
    events: [[4, 'toss', '响豆', [2.2, 0.9], [1.6, 4.2, 1.8], 0.4]],
    beats: [
      [26, '动作 受惊'],
      [93, '动作 疾跑'],
      [121, '动作 回身'],
      [150, '动作 站立']
    ],
    look: [40, 60]
  },
  {
    id: '捡到落果',
    count: 262,
    spot: at(-2, -52, -2.9),
    weather: '金秋',
    wind: 1.1,
    life: { seed: 5, auto: false, needs: { hunger: 0.5, play: 0.7, thirst: 0.1 } },
    cue: { fruit: true },
    lens: [170, 14, 11, 0.3],
    end: [120, 11, 7.2],
    events: [[0, 'life', '自主']],
    beats: [
      [11, '环境 落果'],
      [55, '接触 察觉'],
      [96, '动作 雀跃'],
      [190, '动作 进食'],
      [238, '接触 吃完']
    ],
    look: [30, 160]
  },
  {
    id: '把球拍回来',
    count: 156,
    spot: lawn,
    life: { seed: 5, needs: keen },
    path: [
      [0, 16, 14, 10],
      [70, 62, 14, 10],
      [155, 100, 11, 8.6]
    ],
    events: [[4, 'toss', '传球', [5, 0.6], [1.5, 4.4, 1.5], 0.5]],
    beats: [
      [21, '接触 接球'],
      [33, '动作 疾跑'],
      [106, '动作 拨球'],
      [117, '接触 拍回']
    ],
    look: [55, 126]
  },
  {
    id: '衔球回来',
    count: 232,
    spot: lawn,
    life: { seed: 5, needs: keen },
    path: [
      [0, 16, 14, 10],
      [80, 30, 12, 8.6],
      [231, 84, 10, 7.6]
    ],
    events: [[4, 'toss', '衔回', [5.6, 0.4], [1.2, 3.2, 1.5], 0.5]],
    beats: [
      [21, '接触 接球'],
      [68, '动作 叼起'],
      [88, '接触 衔起'],
      [175, '动作 放球'],
      [194, '接触 放下']
    ],
    look: [40, 130, 216]
  },
  {
    id: '羽毛轻摇',
    count: 88,
    spot: 0,
    lens: [-96, 16, 9.44, -0.08],
    end: [-64, 12, 7.91, 0.09],
    events: [[8, 'life', '逗猫']],
    beats: [[53, '动作 扑蝶']],
    look: [30, 60]
  },
  {
    id: '碰个爪',
    count: 78,
    spot: 0,
    season: '春',
    lens: [-173, 15, 8.4, -0.21],
    end: [-202, 18, 7.18, -0.27],
    events: [[3, 'life', '玩伴']],
    beats: [[41, '动作 拨球']],
    look: [40]
  },
  {
    id: '铜钱起舞',
    count: 176,
    lead: 110,
    spot: lawn,
    weather: '金秋',
    life: { seed: 5, needs: keen },
    lens: [16, 13, 8.8, 0.06],
    end: [-42, 10, 7.4, 0.08],
    events: [[-106, 'toss', '铜钱', [3.2, 0.6], [2, 4.2, 1.5], 0.4]],
    beats: [
      [16, '接触 闻到跟前'],
      [33, '动作 引金'],
      [48, '接触 铜钱入场'],
      [166, '接触 铜钱归位']
    ],
    look: [90, 125]
  },
  {
    id: '铜钱翻浪',
    count: 172,
    lead: 156,
    spot: yard,
    life: { seed: 3, coins: 1, coin: '引金', needs: keen },
    lens: [20, 18, 8.8],
    end: [-30, 14, 7.6],
    events: [[-152, 'toss', '铜钱', [3.2, 0.6], [2, 4.2, 1.5], 0.4]],
    beats: [
      [51, '接触 闻到跟前'],
      [68, '动作 翻金'],
      [76, '接触 铜钱入场'],
      [164, '接触 铜钱归位']
    ],
    look: [100, 130]
  },
  {
    id: '铜钱成摞',
    count: 174,
    lead: 74,
    spot: lawn,
    life: { seed: 5, coins: 1, coin: '引金', needs: keen },
    lens: [-52, 16, 8.6],
    end: [4, 12, 7.2],
    events: [[-70, 'toss', '铜钱', [3.2, 0.6], [2, 4.2, 1.5], 0.4]],
    beats: [
      [52, '接触 闻到跟前'],
      [69, '动作 聚金'],
      [116, '接触 铜钱入场'],
      [162, '接触 铜钱归位']
    ],
    look: [95, 140]
  },
  {
    id: '穿过墨门',
    count: 68,
    spot: { x: 9.44, z: 18.8, yaw: -1.4 },
    weather: '夕照',
    lens: [-8, 23, 11.4, -0.27],
    end: [-20, 26, 9.55, -0.2],
    events: [[12, 'life', '穿梭']],
    beats: [
      [12, '动作 穿梭'],
      [46, '动作 站立']
    ],
    look: [26, 40, 58]
  },
  {
    id: '半空接住',
    count: 126,
    example: 4,
    lens: [-59, 10, 8.29, 0.21],
    end: [-43, 12, 7.48, 0.18],
    raise: [[0.575, 29, 42, 56, 73]],
    beats: [
      [18, '动作 跳跃'],
      [100, '动作 坐下']
    ],
    look: [40, 65, 95]
  }
]

const length = list => list.reduce((n, c) => n + c.count, 0)
const film = (key, name, title, label, chapters) => ({
  key,
  name,
  title,
  label,
  chapters,
  width: 1600,
  height: 1000,
  count: length(chapters)
})
export const films = [
  film('岛', 'garden-tour', '溪畔小院 · 一天和四季', '看试玩', garden),
  film('互动', 'playtime', '和小猫玩', '和它玩', play)
]
