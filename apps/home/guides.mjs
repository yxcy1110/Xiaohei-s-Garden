// Parallel entries let the offline guides change language in place without
// duplicating the embedded animation downloads.
export const guides = {
  garden: {
    title: ['活动场手册', 'Garden guide'],
    open: ['进小院', 'Play'],
    sections: [
      [
        ['初次见面', 'A first visit'],
        [
          '在草地上拖动来转动视角，滚轮或双指缩放。双击小黑看正面，按 O 在近景与全景间切换。按 P 拍照，按 H 看完整按键表。',
          'Drag on the grass to orbit. Scroll or pinch to zoom. Double-click Xiaohei for a front view. Press O for an overview, P for photos or H for all controls.'
        ],
        [
          '小黑会自己玩耍、进食和休息。按 T 打开设置，开启「行为提示」即可查看心情、饱腹和精力。吃空的饭碗会等三分钟才开始添饭。',
          'Xiaohei plays, eats and rests on his own. Press T for Settings and enable Thought bubbles to check his mood, hunger and energy. An empty bowl starts refilling after three minutes in the garden.'
        ]
      ],
      [
        ['玩具与互动', 'Toys and play'],
        [
          '选「衔回」，点一块空地扔球。想扔远些，拖动后快速甩出。选「羽毛」，按住空地慢慢拖动，松手让小黑扑上去。',
          'Choose Fetch, then tap a patch of grass. Flick to throw the ball farther. With the feather, drag slowly over the ground, then release for a pounce.'
        ],
        [
          '拖回篮子可以收走玩具。再点一次卡片或按 Esc 取消。用键盘时，按 Tab 选中卡片，回车拿起，方向键瞄准，再按回车放下。',
          'Drag a toy back into the basket to put it away. Tap its card again or press Esc to cancel. With a keyboard, Tab to a card, press Enter, aim with the arrow keys and press Enter again.'
        ]
      ],
      [
        ['天色与角色画法', 'Light and character style'],
        [
          '按 Y 选择院子的季节、时段、天气和画风。手选只会暂停对应一栏，选择「流转」即可恢复。',
          'Press Y for the season, time, weather and garden style. Picking a value pauses that row. Choose Cycle to resume it.'
        ],
        [
          '设置里的「角色画法」一起改变小黑和嘿咻的外观。还可以调整画质、背景和声音。浏览器开启硬件加速后通常更流畅。',
          'Character style in Settings changes Xiaohei and Heixiu together. You can also adjust quality, background and sound. For smoother play, enable browser hardware acceleration.'
        ]
      ],
      [
        ['手动带路', 'Take control'],
        [
          '在设置里选「手动带路」。点草地让小黑走过去，双击跑过去，也可用触屏摇杆、WASD 或方向键。J 切换步速，Shift 奔跑，空格跳跃或划水，M 打开地图。',
          'Choose Take control in Settings. Click the ground to walk, double-click to run, or use the touch joystick, WASD or arrow keys. J changes pace, Shift runs, Space jumps or paddles and M opens the map.'
        ],
        [
          'F 飞扑，R 翻滚，C 坐下，X 趴下，Z 睡觉，B 选表情。G 切换提起和按压。向上拖动小黑再松手，观察落地与回弹。',
          'F pounces, R rolls, C sits, X lies down, Z sleeps and B opens Faces. G switches between lifting and pressing. Drag Xiaohei upward and release to watch him land and bounce.'
        ]
      ],
      [
        ['记录与回放', 'Record and replay'],
        [
          '从设置开始记录互动，结束后保存到本机。手动带路时按 K 打开回放，暂停后可以逐帧检查。互动记录保存操作数据，换语言仍能回放。',
          'Start recording in Settings, stop and save locally. In manual mode, press K to open replays. Pause to step through frames. Recordings store inputs and replay in either language.'
        ],
        [
          '要修改动作，可下载下面的 JSON，在动作室里调整并保存，再从小院载入。保留原动作的时长、朝向和位移。',
          'To change a motion, download a JSON clip below, edit and save it in the studio, then load it in the garden. Keep the original duration, direction and displacement.'
        ]
      ]
    ],
    samples: [
      ['wash-face', '洗脸', 'Wash face'],
      ['scratch-ear', '挠耳', 'Scratch ear'],
      ['yawn', '打哈欠', 'Yawn'],
      ['loaf', '揣手', 'Loaf'],
      ['sneeze', '打喷嚏', 'Sneeze'],
      ['shake-dry', '甩水', 'Shake dry'],
      ['dig', '刨坑', 'Dig'],
      ['stalk', '伏猎', 'Stalk'],
      ['swat', '连环拍', 'Rapid swats'],
      ['catch-bug', '捉虫', 'Catch bug'],
      ['chase-tail', '追尾巴', 'Chase tail'],
      ['arch-back', '弓背', 'Arch back'],
      ['crab-hop', '螃蟹跳', 'Crab hop'],
      ['belly-up', '晒肚皮', 'Belly up'],
      ['nuzzle', '蹭蹭', 'Nuzzle'],
      ['ask-hug', '讨抱', 'Ask for a hug'],
      ['drink', '喝水', 'Drink'],
      ['eat', '进食', 'Eat'],
      ['chase-butterfly', '扑蝶', 'Chase a butterfly'],
      ['bat-ball', '拨球', 'Bat the ball'],
      ['pick-up', '叼起', 'Pick up'],
      ['drop-ball', '放球', 'Drop the ball'],
      ['draw-coins', '引金', 'Attract coins'],
      ['flip-coins', '翻金', 'Flip coins'],
      ['gather-coins', '聚金', 'Gather coins'],
      ['portal', '穿梭', 'Portal'],
      ['reach', '探爪', 'Reach'],
      ['knead', '踩奶', 'Knead'],
      ['sniff', '闻闻', 'Sniff'],
      ['head-tilt', '歪头', 'Tilt head'],
      ['startle', '受惊', 'Startle'],
      ['hop', '雀跃', 'Hop'],
      ['lick-paw', '舔爪', 'Lick a paw']
    ]
  },
  studio: {
    title: ['动作室手册', 'Studio guide'],
    open: ['打开动作室', 'Open studio'],
    sections: [
      [
        ['修改关键帧', 'Edit keyframes'],
        [
          '载入「站立、下蹲、起身」。三个姿势分别在第 0、12、24 帧。停在第 12 帧，降低胸腔和骨盆，调整脊柱，检查四爪锁定再更新关键帧。',
          'Load Stand, squat and rise. The three poses are at frames 0, 12 and 24. At frame 12, lower the chest and pelvis, adjust the spine, check the paw locks and update the keyframe.'
        ],
        [
          '切换正面、侧面、背面和俯视检查厚度。先关闭物理看骨骼，再开启观察耳朵、尾巴和身体的回弹。保存 JSON，重新载入并播放检查。',
          'Check volume from the front, side, back and above. Switch physics off to inspect the rig, then turn it on to review the ears, tail and body. Save the JSON, reload it and play it back.'
        ]
      ],
      [
        ['提起和按揉', 'Lift and press'],
        [
          '摆姿时拖手柄或输入数值，施力时直接拖动小黑。载入「丙 · 伏低时按揉」，打开物理播放。第 15 帧按入，第 16 帧松开，第 40 帧坐稳。',
          'In pose mode, drag a handle or enter a value. In force mode, drag Xiaohei directly. Load C · Gentle press with physics on. The press is visible at frame 15, the release at 16 and the seated pose at 40.'
        ],
        [
          '按帧复算可检查接触后的回弹。尾巴整体弯向为 0 时居中，负值向小黑右侧弯，正值向左。',
          'Recompute from the start to inspect the rebound. Zero centers the tail. Negative values turn it to Xiaohei’s right and positive values to his left.'
        ]
      ],
      [
        ['原片同步', 'Compare the footage'],
        [
          '从下方选择甲、乙、丙或白底片，再用同帧对照载入 references 目录中对应的 MP4。原片留在本机。白底片为 24 帧每秒，共 96 帧。',
          'Choose A, B, C or the white-background clip. In the comparison view, open the matching MP4 from references. Files stay local. The white-background clip has 96 frames at 24 fps.'
        ]
      ]
    ],
    views: [
      ['a', '甲 · 梦醒与长跃', 'A · Leap'],
      ['b', '乙 · 追逐与飞扑', 'B · Pounce'],
      ['c', '丙 · 小黑的一天', 'C · A day with Xiaohei'],
      ['play', '只看小黑', 'Preview'],
      ['air', '最高点附近', 'Jump apex'],
      ['sit', '播放落座', 'Sit down'],
      ['nape', '抓头部', 'Nape lift'],
      ['grab', '抓尾巴', 'Tail lift'],
      ['tail', '独立尾巴', 'Tail controls'],
      ['compare-C-940', '丙伏低', 'C · Crouch'],
      ['compare-C-956', '丙换爪', 'C · Change paws'],
      ['compare-W-31', '乙白底腾空', 'B · White background'],
      ['compare-A', '对照甲', 'Compare A'],
      ['compare-B', '对照乙', 'Compare B']
    ],
    samples: [
      ['stand-squat-rise', '站立、下蹲、起身', 'Stand, squat and rise'],
      ['deep-squat-frame-12', '修改深度的版本', 'Deep squat'],
      ['tail-turn', '三节摆尾', 'Tail sweep'],
      ['a-full', '甲整段', 'Full clip A'],
      ['b-full', '乙整段', 'Full clip B'],
      ['c-full', '丙整段', 'Full clip C'],
      ['b-white-jump-96', '白底动作', 'White background'],
      ['b-pounce-rebound', '回弹短段', 'Pounce and bounce'],
      ['c-sit-starry', '落座与星星眼', 'Sit with starry eyes'],
      ['b-tail-grab', '抓尾提放', 'Tail lift and release'],
      ['b-jump-grab', '跃起提放', 'Midair lift'],
      ['c-crouch-pet', '丙 · 伏低时按揉', 'C · Gentle press', 'examples']
    ]
  }
}
