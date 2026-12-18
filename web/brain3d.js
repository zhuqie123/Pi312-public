;(() => {
  let threePromise = null
  const loadThree = () => (threePromise ??= import('/vendor/three.module.js'))

  // Anatomical metadata for all 13 core 312 Psychology exam brain structures.
  // IDs 0..7 and 9 preserve full backwards compatibility with existing SQLite `weak` records.
  const BRAIN_STRUCTURES = [
    {
      id: 0,
      group: 'cortex',
      name: '额叶',
      en: 'Frontal Lobe',
      color: '#a78bfa',
      deep: false,
      location: '大脑半球最前部，位于中央沟之前、外侧裂之上，约占大脑皮层 40%。',
      func: '执行功能（计划、决策、抑制控制）、工作记忆、随意运动控制（初级运动皮层）及情绪调节。',
      caseText: '能说出规则，却总在规则改变后沿用旧策略（持续错误）；或出现性格冲动、缺乏规划。',
      examTip: '312 高频：前额叶损伤（如菲尼亚斯·盖奇案例、威斯康星卡片分类测验持续错误）；初级运动区位于中央前回，呈倒置躯体代表区。',
      anchor: [-0.92, 0.56, 0.78],
      cam: { theta: -0.45, phi: 1.36, r: 5.0 }
    },
    {
      id: 1,
      group: 'cortex',
      name: '顶叶',
      en: 'Parietal Lobe',
      color: '#5ecbb7',
      deep: false,
      location: '位于中央沟之后、顶枕沟之前、外侧裂之上，构成大脑顶部后半区域。',
      func: '躯体感觉信息加工（触觉、痛温觉、本体感觉）、空间注意与视觉-空间整合（背侧“在哪里”通路）。',
      caseText: '右侧顶叶相关网络受损后，临摹时钟或花朵时只画右半边，漏掉物体左半边（单侧空间忽略）。',
      examTip: '312 高频：初级躯体感觉区位于中央后回（对侧投射、上下倒置、面积按敏感度而非器官大小分配）；右顶叶损伤与单侧忽略。',
      anchor: [0.38, 0.84, 0.72],
      cam: { theta: 0.22, phi: 1.12, r: 5.0 }
    },
    {
      id: 2,
      group: 'cortex',
      name: '枕叶',
      en: 'Occipital Lobe',
      color: '#f4a86b',
      deep: false,
      location: '大脑半球最后端，位于顶枕沟之后、小脑幕上方。',
      func: '初级视觉皮层（V1 / 纹状皮层）所在地，负责视觉特征（朝向、颜色、运动、空间频率）加工。',
      caseText: '眼部和视神经检查无明显异常，却出现对侧视野缺失（偏盲或皮层盲）。',
      examTip: '312 高频：视觉信号经视交叉、外侧膝状体（丘脑）投射至枕叶距状裂两侧；注意区分“眼部病变”与“皮层视觉损伤”。',
      anchor: [1.34, 0.24, 0.52],
      cam: { theta: 0.96, phi: 1.40, r: 5.0 }
    },
    {
      id: 3,
      group: 'cortex',
      name: '颞叶',
      en: 'Temporal Lobe',
      color: '#6db4f5',
      deep: false,
      location: '大脑半球外侧下部，位于外侧裂之下，前方呈颞极向前突出。',
      func: '听觉信息加工（颞横回初级听觉皮层）、物体识别（腹侧“是什么”通路）、言语理解与长时记忆整合。',
      caseText: '听力基本正常但难以识别熟悉面孔（面孔失认），或听觉言语理解出现明显障碍。',
      examTip: '312 高频：腹侧通路（枕叶→颞叶）负责物体识别；优势半球颞上回后部含威尔尼克区；内侧颞叶包裹海马与杏仁核。',
      anchor: [-0.04, -0.34, 1.02],
      cam: { theta: -0.06, phi: 1.62, r: 4.85 }
    },
    {
      id: 12,
      group: 'language',
      name: '布洛卡区',
      en: "Broca's Area",
      color: '#7c4dff',
      deep: false,
      location: '优势半球（多数人为左半球）额下回后部，紧邻外侧裂前支上方、运动皮层前方。',
      func: '言语运动中枢，负责语法组织、发音程序编排与流畅言语表达。',
      caseText: '能基本听懂他人问话，心里明白想说什么，但说话费力、断断续续、呈“电报式语言”。',
      examTip: '312 必考对比：布洛卡失语（运动性/表达性失语）= 理解相对保留 + 表达不流畅；对比威尔尼克失语的“流利但词不达意”。',
      anchor: [-0.64, 0.04, 1.00],
      cam: { theta: -0.28, phi: 1.48, r: 4.55 }
    },
    {
      id: 13,
      group: 'language',
      name: '威尔尼克区',
      en: "Wernicke's Area",
      color: '#2196f3',
      deep: false,
      location: '优势半球（多数人为左半球）颞上回后部，环绕外侧裂后末端。',
      func: '听觉言语理解中枢，负责将语音流匹配为语义表征并监控有意义的言语输出。',
      caseText: '语速流利、语调自然，但答非所问、内容空洞或混入生造词，且自己往往意识不到错误。',
      examTip: '312 必考对比：威尔尼克失语（感觉性/接受性失语）= 表达流利但理解严重受损；经弓状束连接布洛卡区，弓状束受损可致传导性失语。',
      anchor: [0.42, 0.04, 0.99],
      cam: { theta: 0.24, phi: 1.48, r: 4.55 }
    },
    {
      id: 9,
      group: 'deep',
      name: '胼胝体',
      en: 'Corpus Callosum',
      color: '#e5ce9c',
      deep: true,
      location: '大脑纵裂底部，由逾两亿条白质连合纤维拱形跨越左右半球，位于丘脑上方。',
      func: '连接左右大脑半球皮层的主要信息高速通道，实现双侧感觉、运动与高级认知整合。',
      caseText: '切断后（裂脑人），左视野呈现的物体无法口头说出名称，但可用左手准确摸出对应物品。',
      examTip: '312 经典实验：斯佩里（Sperry）裂脑研究——左视野投射至右半球（非语言优势），信息无法经胼胝体传至左半球言语区。',
      anchor: [-0.02, 0.36, 0.0],
      cam: { theta: -0.05, phi: 1.42, r: 4.55 },
      preferCut: true
    },
    {
      id: 5,
      group: 'deep',
      name: '丘脑',
      en: 'Thalamus',
      color: '#f5c451',
      deep: true,
      location: '间脑背侧成对卵圆形灰质核团，紧贴胼胝体下方、脑干顶端两侧。',
      func: '除嗅觉初级通路外，几乎所有感觉信息传入大脑皮层前的中继站与门控调节中心。',
      caseText: '特定核团受损可引起对侧多种感觉减退或异常疼痛，但初级嗅觉通路不受其直接阻断。',
      examTip: '312 必考例外：所有感觉中只有嗅觉不先经丘脑中继而直接投射至初级嗅皮层；外侧膝状体（视觉）、内侧膝状体（听觉）均属丘脑核团。',
      anchor: [0.10, 0.04, 0.16],
      cam: { theta: -0.10, phi: 1.46, r: 4.50 },
      preferCut: true
    },
    {
      id: 6,
      group: 'deep',
      name: '下丘脑',
      en: 'Hypothalamus',
      color: '#fb7e68',
      deep: true,
      location: '位于丘脑前下方、第三脑室底壁，经垂体柄向下连接脑垂体。',
      func: '调节摄食、饮水、体温、昼夜节律（视交叉上核）、性行为及自主神经与内分泌稳态（HPA 轴）。',
      caseText: '同时出现体温失衡、摄食节律紊乱与渴觉异常，或外侧区受损拒食、腹内侧核受损过度进食。',
      examTip: '312 高频：下丘脑是“内稳态总控中心”——外侧区（饥饿中枢）vs 腹内侧核（饱中枢）；视交叉上核（SCN）调控生物钟。',
      anchor: [-0.24, -0.22, 0.0],
      cam: { theta: -0.22, phi: 1.54, r: 4.45 },
      preferCut: true
    },
    {
      id: 10,
      group: 'deep',
      name: '海马',
      en: 'Hippocampus',
      color: '#38b599',
      deep: true,
      location: '内侧颞叶深处、边缘系统核心结构，左右对称呈海马/C 字形拱绕丘脑外后侧。',
      func: '将短时信息巩固为长时陈述性记忆（情景/语义记忆），以及空间认知地图（位置细胞）。',
      caseText: '手术切除双侧内侧颞叶后，能记住早年经历和学会新动作技能，却无法记住几分钟前新认识的人（顺行性遗忘）。',
      examTip: '312 必考病例：H.M. 患者——海马负责陈述性记忆的“巩固”而非最终仓库，且不影响程序性记忆（如镜画任务正常进步）。',
      anchor: [0.28, -0.22, 0.44],
      cam: { theta: 0.34, phi: 1.50, r: 4.65 },
      preferXray: true
    },
    {
      id: 11,
      group: 'deep',
      name: '杏仁核',
      en: 'Amygdala',
      color: '#f0698c',
      deep: true,
      location: '内侧颞叶深部、紧贴海马最前端的一对杏仁状灰质核团，属边缘系统。',
      func: '快速评估威胁与情绪效价（尤其是恐惧与愤怒）、恐惧条件反射习得及情绪记忆增强。',
      caseText: '能正常识别物体形状，却难以辨认恐惧面部表情，在危险情境下缺乏正常的恐惧条件反应。',
      examTip: '312 必考对比：海马管“情景记忆的巩固”，杏仁核管“情绪体验与情绪记忆强化”（如 LeDoux 情绪双通路中的丘脑→杏仁核快速通路）。',
      anchor: [-0.30, -0.36, 0.44],
      cam: { theta: -0.40, phi: 1.56, r: 4.55 },
      preferXray: true
    },
    {
      id: 4,
      group: 'hindbrain',
      name: '小脑',
      en: 'Cerebellum',
      color: '#df8be5',
      deep: false,
      location: '颅后窝内，位于枕叶下方、脑干（脑桥与延髓）背侧，表面具细密平行横沟（小脑叶）。',
      func: '维持身体平衡与姿势、精细动作协调与时序校准，以及经典条件反射与程序性运动学习。',
      caseText: '伸手拿杯子时常越过目标并伴意向性震颤，走直线摇晃不稳（共济失调）。',
      examTip: '312 高频：小脑损伤表现为运动不协调而非瘫痪；同时参与眨眼条件反射等程序性记忆学习。',
      anchor: [0.92, -0.60, 0.42],
      cam: { theta: 0.68, phi: 1.66, r: 4.85 }
    },
    {
      id: 7,
      group: 'hindbrain',
      name: '脑干',
      en: 'Brainstem',
      color: '#98a1c6',
      deep: true,
      location: '大脑底面中线向下延续至脊髓，自上而下依次为中脑、脑桥（前凸）与延髓。',
      func: '延髓维持呼吸、心跳等基本生命中枢；脑桥参与睡眠调节与桥接；网状结构（ARAS）调控觉醒与意识水平。',
      caseText: '觉醒水平骤降甚至陷入昏迷时，需重点考虑上行网状激活系统（ARAS）受损；延髓损伤危及呼吸心跳。',
      examTip: '312 高频：脑干包含中脑、脑桥、延髓；回查本地 2024 题本第 3 题考查觉醒（上行网状激活系统），第 77 题涉及情绪调节与脑区连接。',
      anchor: [0.24, -0.74, 0.0],
      cam: { theta: -0.24, phi: 1.62, r: 4.80 },
      preferCut: true
    }
  ]

  // ---------- Procedural 3D Brain Sculpting ----------
  // Right-handed anatomical coordinates:
  //   -X = Anterior (Frontal pole -> LEFT in Left Lateral View)
  //   +X = Posterior (Occipital pole -> RIGHT in Left Lateral View)
  //   +Y = Superior (Top)
  //   -Y = Inferior (Bottom / Brainstem)
  //   +Z = Left hemisphere (faces default camera)
  //   -Z = Right hemisphere

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)
  }

  // Smooth anatomical lobe boundaries
  function sylvianY(x) {
    return -0.04 + 0.34 * x + 0.05 * x * x
  }
  function centralX(y) {
    return -0.20 + 0.29 * y
  }
  function occipX(y) {
    return 0.80 + 0.10 * y
  }
  function dOccipital(p) { return p.x - occipX(p.y) }
  function dCentral(p) { return centralX(p.y) - p.x }
  function dTemporal(p) {
    // Classic lateral-inferior temporal thumb extending anteriorly to x ≈ -0.74
    const belowSylvian = sylvianY(p.x) - p.y
    const behindFrontNotch = p.x + 0.72 + 0.36 * (p.y + 0.28)
    const k = 0.15
    const h = clamp(0.5 + 0.5 * (behindFrontNotch - belowSylvian) / k, 0, 1)
    return behindFrontNotch * (1 - h) + belowSylvian * h - k * h * (1 - h)
  }

  // Domain-warped organic cerebral gyri/sulci field (0 = narrow dark sulcus groove, 1 = plump rounded gyrus)
  function gyriField(x, y, z) {
    const wx = x * 5.6 + 0.72 * Math.sin(y * 4.8 + z * 4.1) + 0.34 * Math.cos(z * 6.4 - x * 3.5)
    const wy = y * 5.6 + 0.72 * Math.cos(z * 4.6 + x * 4.0) + 0.34 * Math.sin(x * 6.2 + y * 3.6)
    const wz = z * 5.6 + 0.72 * Math.sin(x * 4.4 - y * 4.3) + 0.34 * Math.cos(y * 5.9 + z * 3.1)
    const f1 = Math.sin(wx) * Math.cos(wy) + Math.sin(wy) * Math.cos(wz) + Math.sin(wz) * Math.cos(wx)
    const f2 = Math.sin(wx * 1.95 + 1.1) * Math.cos(wz * 1.85 - 0.7) * 0.30
    const v = (f1 + f2) / 2.2
    return Math.pow(clamp(Math.abs(v) * 1.45, 0, 1), 0.50)
  }

  // Maps a unit-sphere direction (ux, uy, uz) to anatomically proportioned hemisphere coordinates
  function macroHemispherePoint(ux, uy, uz, side) {
    const softPos = 0.5 * (uz + Math.sqrt(uz * uz + 0.032))
    let zMag = 0.026 + 0.040 * (uz + 1) + 1.05 * softPos

    let x = ux * 1.66
    let y = uy * 1.12

    // Gentle parietal-frontal superior dome
    const topMask = smoothstep(-0.1, 0.85, uy)
    y += 0.14 * topMask * Math.exp(-Math.pow((ux - 0.10) / 0.74, 2))

    // Width taper toward frontal and occipital poles
    const apTaper = 1.04 - 0.28 * Math.pow(Math.abs(ux), 1.85) + 0.07 * Math.exp(-Math.pow((ux - 0.12) / 0.45, 2))
    zMag *= apTaper

    const latFactor = smoothstep(-0.15, 0.42, uz)
    if (uy < 0) {
      const bot = -uy
      // Higher orbital floor under frontal lobe (creates natural fronto-temporal step!)
      const frontBase = smoothstep(-0.08, -0.52, ux)
      y += 0.66 * bot * frontBase

      // Posterior tentorial arch making room for the cerebellum underneath occipital lobe
      const backBase = smoothstep(0.32, 0.82, ux)
      y += 0.68 * bot * backBase

      // Temporal lobe ventral-lateral contour (hanging gently below Sylvian fissure)
      const tempBelly = Math.exp(-Math.pow((ux + 0.02) / 0.40, 2)) * latFactor
      y -= 0.06 * bot * tempBelly
      zMag += 0.10 * bot * tempBelly
    }

    // Rounded temporal pole jutting slightly forward underneath the frontal orbital rim
    const tempPole = Math.exp(-Math.pow((ux + 0.34) / 0.24, 2) - Math.pow((uy + 0.38) / 0.24, 2)) * latFactor
    x -= 0.11 * tempPole
    zMag += 0.08 * tempPole

    // Medial hilum recess framing corpus callosum and thalamus in sagittal cut
    const medMask = smoothstep(0.05, -0.55, uz)
    const hilum = Math.exp(-Math.pow((x + 0.02) / 0.62, 2) - Math.pow((y + 0.08) / 0.42, 2))
    zMag += 0.16 * medMask * hilum

    return { x, y, z: side * zMag, ux, uy, uz, latFactor }
  }

  // Exact triangle clipping along smooth signed-distance curve f(v) = 0 for crisp curved lobe borders
  function splitTriangles(tris, fn) {
    const pos = [], neg = []
    const lerpV = (a, b, t) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      ux: a.ux + (b.ux - a.ux) * t,
      uy: a.uy + (b.uy - a.uy) * t,
      uz: a.uz + (b.uz - a.uz) * t,
      latFactor: a.latFactor + (b.latFactor - a.latFactor) * t
    })
    for (let i = 0; i < tris.length; i++) {
      const tri = tris[i]
      const d = [fn(tri[0]), fn(tri[1]), fn(tri[2])]
      const pIdx = [], nIdx = []
      for (let k = 0; k < 3; k++) (d[k] >= 0 ? pIdx : nIdx).push(k)
      if (pIdx.length === 3) { pos.push(tri); continue }
      if (nIdx.length === 3) { neg.push(tri); continue }
      const loneIsPos = pIdx.length === 1
      const i0 = loneIsPos ? pIdx[0] : nIdx[0]
      const i1 = (i0 + 1) % 3
      const i2 = (i0 + 2) % 3
      const v0 = tri[i0], v1 = tri[i1], v2 = tri[i2]
      const d0 = d[i0], d1 = d[i1], d2 = d[i2]
      const a = lerpV(v0, v1, d0 / (d0 - d1))
      const b = lerpV(v0, v2, d0 / (d0 - d2))
      if (loneIsPos) {
        pos.push([v0, a, b])
        neg.push([a, v1, v2], [a, v2, b])
      } else {
        neg.push([v0, a, b])
        pos.push([a, v1, v2], [a, v2, b])
      }
    }
    return { pos, neg }
  }

  // Smooth shared vertex normals computed across welded quantized coordinates (eliminates triangle faceting!)
  function computeSmoothWeldedNormals(THREE, geo) {
    const pos = geo.attributes.position
    const count = pos.count
    const acc = new Map()
    const keys = new Array(count)
    const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3()
    const cb = new THREE.Vector3(), ab = new THREE.Vector3()

    for (let i = 0; i < count; i++) {
      const k = Math.round(pos.getX(i) * 1200) + '_' + Math.round(pos.getY(i) * 1200) + '_' + Math.round(pos.getZ(i) * 1200)
      keys[i] = k
      if (!acc.has(k)) acc.set(k, [0, 0, 0])
    }
    for (let i = 0; i < count; i += 3) {
      pA.fromBufferAttribute(pos, i)
      pB.fromBufferAttribute(pos, i + 1)
      pC.fromBufferAttribute(pos, i + 2)
      cb.subVectors(pC, pB)
      ab.subVectors(pA, pB)
      cb.cross(ab) // area-weighted face normal
      for (let j = 0; j < 3; j++) {
        const s = acc.get(keys[i + j])
        s[0] += cb.x; s[1] += cb.y; s[2] += cb.z
      }
    }
    const normals = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const s = acc.get(keys[i])
      const len = Math.hypot(s[0], s[1], s[2]) || 1
      normals[i * 3] = s[0] / len
      normals[i * 3 + 1] = s[1] / len
      normals[i * 3 + 2] = s[2] / len
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  }

  function corticalDisplace(v, side) {
    const nx = v.ux * 0.72
    const ny = v.uy * 0.92
    const nz = side * (v.uz < -0.15 ? -0.35 : Math.max(0.15, v.uz))
    const nLen = Math.hypot(nx, ny, nz) || 1
    const onx = nx / nLen, ony = ny / nLen, onz = nz / nLen

    const latWeight = 0.28 + 0.72 * v.latFactor
    const g = gyriField(v.x, v.y, Math.abs(v.z))

    // Prominent anatomical fissures along lobe boundaries
    const sylvDist = Math.abs(v.y - sylvianY(v.x))
    const sylvActive = smoothstep(-0.78, -0.42, v.x) * smoothstep(0.84, 0.48, v.x) * v.latFactor
    const sylvCrease = Math.exp(-Math.pow(sylvDist / 0.082, 2)) * sylvActive

    const centDist = Math.abs(v.x - centralX(v.y))
    const centActive = smoothstep(-0.10, 0.14, v.y) * (0.45 + 0.55 * v.latFactor)
    const centCrease = Math.exp(-Math.pow(centDist / 0.065, 2)) * centActive

    const occDist = Math.abs(v.x - occipX(v.y))
    const occCrease = Math.exp(-Math.pow(occDist / 0.065, 2)) * (0.45 + 0.55 * v.latFactor)

    const majorCrease = clamp(sylvCrease * 1.2 + centCrease * 0.8 + occCrease * 0.65, 0, 1.3)
    const disp = ((g - 0.50) * 0.078 - majorCrease * 0.068) * latWeight
    const ao = clamp(0.56 + 0.48 * g - majorCrease * 0.26, 0.36, 1.05)

    return {
      x: v.x + onx * disp,
      y: v.y + ony * disp,
      z: v.z + onz * disp,
      ao
    }
  }

  function buildLobeGeometry(THREE, tris, side) {
    const count = tris.length * 3
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)

    for (let i = 0; i < tris.length; i++) {
      const tri = tris[i]
      for (let k = 0; k < 3; k++) {
        const d = corticalDisplace(tri[k], side)
        const idx = (i * 3 + k) * 3
        positions[idx] = d.x
        positions[idx + 1] = d.y
        positions[idx + 2] = d.z
        colors[idx] = d.ao
        colors[idx + 1] = d.ao
        colors[idx + 2] = d.ao
      }
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    computeSmoothWeldedNormals(THREE, geo)
    return geo
  }

  // Build all 4 lobes of one hemisphere from high-res subdivided icosahedron (detail 5 -> silky smooth gyri!)
  function buildHemisphereLobes(THREE, side) {
    const base = new THREE.IcosahedronGeometry(1, 5)
    const posAttr = base.attributes.position
    const rawTris = []
    for (let i = 0; i < posAttr.count; i += 3) {
      const a = macroHemispherePoint(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i), side)
      const b = macroHemispherePoint(posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1), side)
      const c = macroHemispherePoint(posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2), side)
      rawTris.push(side > 0 ? [a, b, c] : [a, c, b])
    }
    base.dispose()

    const s1 = splitTriangles(rawTris, dOccipital)
    const s2 = splitTriangles(s1.neg, dTemporal)
    const s3 = splitTriangles(s2.neg, dCentral)

    return {
      0: buildLobeGeometry(THREE, s3.pos, side), // Frontal
      1: buildLobeGeometry(THREE, s3.neg, side), // Parietal
      2: buildLobeGeometry(THREE, s1.pos, side), // Occipital
      3: buildLobeGeometry(THREE, s2.pos, side)  // Temporal
    }
  }

  // Conformal cortical patch for left-hemisphere language areas (Broca & Wernicke)
  // hugs the exact sculpted gyri surface seamlessly like an anatomical highlight zone!
  function buildCorticalPatch(THREE, centerUx, centerUy, radiusU, radiusV) {
    const segs = 28, rings = 12
    const positions = [], colors = [], indices = []
    for (let r = 0; r <= rings; r++) {
      const rho = r / rings
      const ease = Math.cos(rho * Math.PI * 0.5) // domes gently at center, tapers flush to cortex at rim
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2
        const ux = centerUx + Math.cos(ang) * radiusU * rho
        const uy = centerUy + Math.sin(ang) * radiusV * rho
        const uz = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, ux * ux + uy * uy)))
        const m = macroHemispherePoint(ux, uy, uz, 1)
        const d = corticalDisplace(m, 1)
        const nLen = Math.hypot(ux * 0.72, uy * 0.92, uz) || 1
        const lift = 0.006 + ease * 0.024
        positions.push(
          d.x + (ux * 0.72 / nLen) * lift,
          d.y + (uy * 0.92 / nLen) * lift,
          d.z + (uz / nLen) * lift
        )
        const ao = clamp(d.ao * 0.9 + 0.14, 0.55, 1.05)
        colors.push(ao, ao, ao)
      }
    }
    const stride = segs + 1
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s
        const b = a + 1
        const c = (r + 1) * stride + s
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
  }

  // Sculpted Cerebellum with fine horizontal parallel folia grooves
  function buildCerebellumGeometry(THREE) {
    const parts = []
    for (const s of [-1, 1]) {
      const g = new THREE.SphereGeometry(0.45, 42, 32)
      const p = g.attributes.position
      const colors = new Float32Array(p.count * 3)
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i) * 1.14
        let y = p.getY(i) * 0.78
        let z = p.getZ(i) * 1.04
        if (y > 0.1) y *= 0.85
        const folia = 0.5 + 0.5 * Math.sin(y * 40 + x * 4.5)
        const ridge = Math.pow(folia, 0.62)
        const len = Math.hypot(x, y, z) || 1
        const d = (ridge - 0.5) * 0.026
        x += (x / len) * d + 0.90
        y += (y / len) * d - 0.60
        z += (z / len) * d + s * 0.35
        p.setXYZ(i, x, y, z)
        const ao = 0.66 + 0.38 * ridge
        colors[i * 3] = ao; colors[i * 3 + 1] = ao; colors[i * 3 + 2] = ao
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      g.computeVertexNormals()
      parts.push(g)
    }
    const v = new THREE.SphereGeometry(0.28, 24, 20)
    const vp = v.attributes.position
    const vc = new Float32Array(vp.count * 3)
    for (let i = 0; i < vp.count; i++) {
      const x = vp.getX(i) * 1.15 + 0.82
      const y = vp.getY(i) * 0.90 - 0.57
      const z = vp.getZ(i) * 0.76
      const folia = 0.5 + 0.5 * Math.sin(y * 42)
      vp.setXYZ(i, x + (folia - 0.5) * 0.015, y, z)
      const ao = 0.68 + 0.34 * folia
      vc[i * 3] = ao; vc[i * 3 + 1] = ao; vc[i * 3 + 2] = ao
    }
    v.setAttribute('color', new THREE.BufferAttribute(vc, 3))
    v.computeVertexNormals()
    parts.push(v)
    return mergeSimpleGeometries(THREE, parts)
  }

  // Sculpted Brainstem (Midbrain + bulging anterior Pons + tapering Medulla)
  function buildBrainstemGeometry(THREE) {
    const geo = new THREE.CylinderGeometry(0.21, 0.13, 1.12, 32, 36)
    const p = geo.attributes.position
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const rawX = p.getX(i), rawY = p.getY(i), rawZ = p.getZ(i)
      const t = (rawY + 0.56) / 1.12
      const centerX = 0.12 + (1 - t) * 0.30
      const centerY = -0.18 - (1 - t) * 1.06

      const pons = Math.exp(-Math.pow((t - 0.62) / 0.16, 2))
      const mid = Math.exp(-Math.pow((t - 0.94) / 0.12, 2))
      const med = smoothstep(0.45, 0.0, t)

      let rx = rawX * (1 + pons * 0.42 + mid * 0.28 - med * 0.20)
      let rz = rawZ * (1 + pons * 0.45 + mid * 0.34 - med * 0.22)
      if (rawX < 0) rx -= pons * 0.13 * Math.min(1, -rawX / 0.16)
      const midGroove = Math.exp(-Math.pow(rawZ / 0.05, 2)) * (rawX < 0 ? 1 : 0.3) * 0.014

      p.setXYZ(i, centerX + rx + midGroove, centerY, rz)
      const fiber = pons * (0.5 + 0.5 * Math.sin(t * 72))
      const ao = clamp(0.84 + 0.14 * fiber - midGroove * 4, 0.70, 1.02)
      colors[i * 3] = ao; colors[i * 3 + 1] = ao; colors[i * 3 + 2] = ao
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    return geo
  }

  // Corpus Callosum
  function buildCorpusCallosumGeometry(THREE) {
    const shape = new THREE.Shape()
    shape.moveTo(-0.56, -0.02)
    shape.bezierCurveTo(-0.74, 0.12, -0.45, 0.44, 0.02, 0.42)
    shape.bezierCurveTo(0.44, 0.40, 0.68, 0.25, 0.66, 0.08)
    shape.bezierCurveTo(0.64, -0.04, 0.48, -0.03, 0.44, 0.09)
    shape.bezierCurveTo(0.36, 0.22, 0.18, 0.27, 0.0, 0.27)
    shape.bezierCurveTo(-0.26, 0.27, -0.46, 0.16, -0.48, 0.03)
    shape.bezierCurveTo(-0.49, -0.05, -0.39, -0.08, -0.35, -0.04)
    shape.bezierCurveTo(-0.44, -0.10, -0.52, -0.08, -0.56, -0.02)

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 28
    })
    geo.translate(0, 0, -0.21)
    addUniformAO(THREE, geo, (x, y) => 0.88 + 0.10 * Math.sin(x * 16 + y * 10))
    geo.computeVertexNormals()
    return geo
  }

  function buildThalamusGeometry(THREE) {
    const parts = []
    for (const s of [-1, 1]) {
      const g = new THREE.SphereGeometry(1, 28, 20)
      g.scale(0.30, 0.19, 0.16)
      g.translate(0.08, 0.0, s * 0.19)
      addUniformAO(THREE, g, (x, y) => 0.90 + 0.08 * Math.cos(x * 12 + y * 10))
      parts.push(g)
    }
    const bridge = new THREE.CylinderGeometry(0.065, 0.065, 0.28, 16)
    bridge.rotateX(Math.PI / 2)
    bridge.translate(0.06, 0.01, 0)
    addUniformAO(THREE, bridge, () => 0.88)
    parts.push(bridge)
    return mergeSimpleGeometries(THREE, parts)
  }

  function buildHypothalamusGeometry(THREE) {
    const parts = []
    const main = new THREE.SphereGeometry(1, 24, 18)
    main.scale(0.17, 0.14, 0.14)
    main.translate(-0.20, -0.20, 0)
    addUniformAO(THREE, main, () => 0.94)
    parts.push(main)

    const stalk = new THREE.CylinderGeometry(0.042, 0.026, 0.18, 14)
    stalk.rotateZ(0.28)
    stalk.translate(-0.24, -0.33, 0)
    addUniformAO(THREE, stalk, () => 0.88)
    parts.push(stalk)

    const pit = new THREE.SphereGeometry(0.065, 16, 14)
    pit.scale(1.15, 0.88, 1.05)
    pit.translate(-0.27, -0.43, 0)
    addUniformAO(THREE, pit, () => 0.96)
    parts.push(pit)
    return mergeSimpleGeometries(THREE, parts)
  }

  function buildHippocampusGeometry(THREE) {
    const parts = []
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, -0.38, s * 0.44),
        new THREE.Vector3(0.08, -0.39, s * 0.49),
        new THREE.Vector3(0.34, -0.24, s * 0.45),
        new THREE.Vector3(0.45, 0.04, s * 0.29),
        new THREE.Vector3(0.28, 0.22, s * 0.14),
        new THREE.Vector3(-0.04, 0.19, s * 0.07),
        new THREE.Vector3(-0.19, -0.04, s * 0.08)
      ])
      const tube = new THREE.TubeGeometry(curve, 44, 0.068, 14, false)
      const p = tube.attributes.position
      const colors = new Float32Array(p.count * 3)
      for (let i = 0; i < p.count; i++) {
        const seg = Math.floor(i / 15) / 44
        const center = curve.getPointAt(clamp(seg, 0, 1))
        const scale = seg < 0.45 ? 1.28 - seg * 0.5 : Math.max(0.45, 1.05 - seg * 0.72)
        p.setXYZ(
          i,
          center.x + (p.getX(i) - center.x) * scale,
          center.y + (p.getY(i) - center.y) * scale,
          center.z + (p.getZ(i) - center.z) * scale
        )
        const ao = 0.86 + 0.14 * Math.sin(seg * 42)
        colors[i * 3] = ao; colors[i * 3 + 1] = ao; colors[i * 3 + 2] = ao
      }
      tube.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      tube.computeVertexNormals()
      parts.push(tube)
    }
    return mergeSimpleGeometries(THREE, parts)
  }

  function buildAmygdalaGeometry(THREE) {
    const parts = []
    for (const s of [-1, 1]) {
      const g = new THREE.SphereGeometry(1, 20, 16)
      g.scale(0.12, 0.105, 0.105)
      g.translate(-0.27, -0.35, s * 0.43)
      addUniformAO(THREE, g, () => 0.96)
      parts.push(g)
    }
    return mergeSimpleGeometries(THREE, parts)
  }

  function buildArcuateBridge(THREE) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 0.06, 1.05),
      new THREE.Vector3(-0.32, 0.36, 1.08),
      new THREE.Vector3(0.10, 0.38, 1.07),
      new THREE.Vector3(0.40, 0.10, 1.04)
    ])
    return new THREE.TubeGeometry(curve, 32, 0.022, 10, false)
  }

  function addUniformAO(THREE, geo, fn) {
    const p = geo.attributes.position
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const ao = clamp(fn(p.getX(i), p.getY(i), p.getZ(i)), 0.6, 1.05)
      colors[i * 3] = ao; colors[i * 3 + 1] = ao; colors[i * 3 + 2] = ao
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }

  function mergeSimpleGeometries(THREE, geos) {
    const nonIdx = geos.map(g => (g.index ? g.toNonIndexed() : g))
    let total = 0
    for (const g of nonIdx) total += g.attributes.position.count
    const pos = new Float32Array(total * 3)
    const norm = new Float32Array(total * 3)
    const col = new Float32Array(total * 3)
    let offset = 0
    for (const g of nonIdx) {
      if (!g.attributes.normal) g.computeVertexNormals()
      const n = g.attributes.position.count
      pos.set(g.attributes.position.array, offset * 3)
      norm.set(g.attributes.normal.array, offset * 3)
      if (g.attributes.color) col.set(g.attributes.color.array, offset * 3)
      else col.fill(0.92, offset * 3, (offset + n) * 3)
      offset += n
      g.dispose()
    }
    const merged = new THREE.BufferGeometry()
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
    merged.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return merged
  }

  // ---------- Interactive Controller ----------
  let activeInstance = null

  function unmountBrain3D() {
    if (!activeInstance) return
    activeInstance.dispose()
    activeInstance = null
  }
  function syncBrain3D(opts) { if (activeInstance) activeInstance.sync(opts) }
  function setBrain3DPreset(preset) { if (activeInstance) activeInstance.applyPreset(preset) }
  function setBrain3DState(patch) { if (activeInstance) activeInstance.patch(patch) }

  async function mountBrain3D(container, initial) {
    unmountBrain3D()
    if (!container) return

    let disposed = false
    const placeholder = container.querySelector('.brain-loading')

    let THREE
    try {
      THREE = await loadThree()
    } catch {
      if (placeholder) placeholder.textContent = '3D 引擎加载失败，请刷新页面重试。'
      return
    }
    if (disposed || !container.isConnected) return

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      if (placeholder) placeholder.textContent = '当前浏览器未启用 WebGL，无法渲染 3D 脑模型。可直接使用右侧结构列表学习。'
      return
    }

    const canvasHost = container.querySelector('.brain-canvas')
    const labelLayer = container.querySelector('.brain-labels')
    if (!canvasHost) { renderer.dispose(); return }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.outputColorSpace = THREE.SRGBColorSpace
    canvasHost.innerHTML = ''
    canvasHost.appendChild(renderer.domElement)
    if (placeholder) placeholder.hidden = true

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 40)

    const hemiLight = new THREE.HemisphereLight(0xfcfaff, 0x6b6096, 1.08)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xfffaf4, 1.48)
    keyLight.position.set(-3.2, 4.6, 5.2)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xd9e8ff, 0.72)
    fillLight.position.set(4.5, 1.8, -3.5)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xc7b8ff, 0.65)
    rimLight.position.set(0.2, -3.2, -4.4)
    scene.add(rimLight)

    const brainRoot = new THREE.Group()
    brainRoot.position.y = 0.18
    scene.add(brainRoot)

    const leftHemiGroup = new THREE.Group()
    const rightHemiGroup = new THREE.Group()
    const deepGroup = new THREE.Group()
    brainRoot.add(leftHemiGroup, rightHemiGroup, deepGroup)

    const meshMap = new Map()
    const pickables = []
    const registerMesh = (id, mesh, parent, isCortex, side = 0) => {
      mesh.userData = { id, isCortex, side }
      parent.add(mesh)
      if (!meshMap.has(id)) meshMap.set(id, [])
      meshMap.get(id).push(mesh)
      pickables.push(mesh)
    }

    const makeMat = (hex, isCortex) => new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      vertexColors: true,
      roughness: isCortex ? 0.54 : 0.40,
      metalness: 0.02,
      clearcoat: isCortex ? 0.22 : 0.32,
      clearcoatRoughness: isCortex ? 0.44 : 0.30,
      sheen: isCortex ? 0.28 : 0.16,
      sheenColor: new THREE.Color(0xffffff),
      sheenRoughness: 0.62,
      transparent: false,
      opacity: 1,
      side: THREE.DoubleSide
    })

    // Left & Right smooth high-res cortical hemispheres
    const leftLobes = buildHemisphereLobes(THREE, 1)
    const rightLobes = buildHemisphereLobes(THREE, -1)
    for (const id of [0, 1, 2, 3]) {
      const info = BRAIN_STRUCTURES.find(s => s.id === id)
      registerMesh(id, new THREE.Mesh(leftLobes[id], makeMat(info.color, true)), leftHemiGroup, true, 1)
      registerMesh(id, new THREE.Mesh(rightLobes[id], makeMat(info.color, true)), rightHemiGroup, true, -1)
    }

    // Conformal left-hemisphere language patches (Broca & Wernicke)
    const brocaInfo = BRAIN_STRUCTURES.find(s => s.id === 12)
    const brocaMesh = new THREE.Mesh(buildCorticalPatch(THREE, -0.39, 0.05, 0.135, 0.105), makeMat(brocaInfo.color, true))
    brocaMesh.renderOrder = 3
    registerMesh(12, brocaMesh, leftHemiGroup, true, 1)

    const wernickeInfo = BRAIN_STRUCTURES.find(s => s.id === 13)
    const wernickeMesh = new THREE.Mesh(buildCorticalPatch(THREE, 0.25, 0.03, 0.145, 0.105), makeMat(wernickeInfo.color, true))
    wernickeMesh.renderOrder = 3
    registerMesh(13, wernickeMesh, leftHemiGroup, true, 1)

    // Arcuate fasciculus accent line connecting Broca & Wernicke
    const arcuateMat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0x6444cd,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.0
    })
    const arcuateMesh = new THREE.Mesh(buildArcuateBridge(THREE), arcuateMat)
    arcuateMesh.visible = false
    leftHemiGroup.add(arcuateMesh)

    const deepBuilders = [
      [9, buildCorpusCallosumGeometry],
      [5, buildThalamusGeometry],
      [6, buildHypothalamusGeometry],
      [10, buildHippocampusGeometry],
      [11, buildAmygdalaGeometry],
      [4, buildCerebellumGeometry],
      [7, buildBrainstemGeometry]
    ]
    for (const [id, builder] of deepBuilders) {
      const info = BRAIN_STRUCTURES.find(s => s.id === id)
      const mesh = new THREE.Mesh(builder(THREE), makeMat(info.color, false))
      mesh.renderOrder = 4
      registerMesh(id, mesh, deepGroup, false, 0)
    }

    const st = {
      selected: initial.selected ?? 0,
      weak: initial.weak || {},
      opacity: initial.opacity ?? 1,
      split: initial.split ?? 0,
      cutLeft: !!initial.cutLeft,
      showLabels: initial.showLabels !== false,
      quizMode: !!initial.quizMode,
      quizCorrectId: initial.quizCorrectId ?? -1,
      quizWrongId: initial.quizWrongId ?? -1,
      hovered: -1,
      preset: initial.preset || 'left'
    }

    const cam = {
      theta: -0.24, phi: 1.44, r: 5.05,
      tTheta: -0.24, tPhi: 1.44, tR: 5.05,
      panX: 0, panY: 0, tPanX: 0, tPanY: 0
    }
    const anim = { opacity: st.opacity, split: st.split }

    const labelNodes = new Map()
    if (labelLayer) {
      labelLayer.innerHTML = ''
      for (const info of BRAIN_STRUCTURES) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'brain-pin'
        el.hidden = true
        el.dataset.id = String(info.id)
        el.innerHTML = '<i class="dot" style="background:' + info.color + '"></i><span>' + info.name + '</span>'
        el.onclick = e => {
          e.stopPropagation()
          initial.onSelect?.(info.id)
        }
        labelLayer.appendChild(el)
        labelNodes.set(info.id, el)
      }
    }

    function applyPreset(preset, focusCurrent = false) {
      st.preset = preset
      if (preset === 'left') {
        st.cutLeft = false; st.opacity = 1; st.split = 0
        cam.tTheta = -0.24; cam.tPhi = 1.44; cam.tR = 5.05
      } else if (preset === 'right') {
        st.cutLeft = false; st.opacity = 1; st.split = 0
        cam.tTheta = Math.PI + 0.24; cam.tPhi = 1.44; cam.tR = 5.05
      } else if (preset === 'sagittal') {
        st.cutLeft = true; st.opacity = 0.94; st.split = 0
        cam.tTheta = -0.04; cam.tPhi = 1.48; cam.tR = 4.70
      } else if (preset === 'xray') {
        st.cutLeft = false; st.opacity = 0.20; st.split = 0.14
        cam.tTheta = -0.32; cam.tPhi = 1.42; cam.tR = 4.85
      } else if (preset === 'top') {
        st.cutLeft = false; st.opacity = 1; st.split = 0.16
        cam.tTheta = 0.0; cam.tPhi = 0.22; cam.tR = 5.05
      }
      cam.tPanX = 0; cam.tPanY = 0
      if (focusCurrent) focusOn(st.selected, false)
      initial.onViewChange?.({ opacity: st.opacity, split: st.split, cutLeft: st.cutLeft, preset: st.preset })
    }

    function shortestAngle(from, to) {
      let diff = ((to - from + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
      return from + diff
    }

    function focusOn(id, autoReveal = true) {
      const info = BRAIN_STRUCTURES.find(s => s.id === id)
      if (!info) return
      if (autoReveal && !st.quizMode) {
        if (info.deep) {
          if (info.preferCut && !st.cutLeft && st.opacity > 0.45) {
            st.cutLeft = true; st.opacity = 0.94; st.preset = 'sagittal'
          } else if (info.preferXray && st.opacity > 0.42 && !st.cutLeft) {
            st.opacity = 0.20; st.split = Math.max(st.split, 0.14); st.preset = 'xray'
          }
          initial.onViewChange?.({ opacity: st.opacity, split: st.split, cutLeft: st.cutLeft, preset: st.preset })
        } else if (info.group === 'language') {
          st.cutLeft = false; st.opacity = 1; st.split = 0; st.preset = 'left'
          initial.onViewChange?.({ opacity: st.opacity, split: st.split, cutLeft: st.cutLeft, preset: st.preset })
        }
      }
      if (info.cam) {
        cam.tTheta = shortestAngle(cam.tTheta, info.cam.theta)
        cam.tPhi = info.cam.phi
        cam.tR = info.cam.r
        cam.tPanX = 0; cam.tPanY = 0
      }
    }

    function sync(opts) {
      const prevSelected = st.selected
      if (opts.selected !== undefined) st.selected = opts.selected
      if (opts.weak !== undefined) st.weak = opts.weak
      if (opts.showLabels !== undefined) st.showLabels = opts.showLabels
      if (opts.quizMode !== undefined) st.quizMode = opts.quizMode
      if (opts.quizCorrectId !== undefined) st.quizCorrectId = opts.quizCorrectId
      if (opts.quizWrongId !== undefined) st.quizWrongId = opts.quizWrongId
      if (opts.focus && opts.selected !== undefined) focusOn(opts.selected, opts.autoReveal !== false)
      else if (opts.selected !== undefined && opts.selected !== prevSelected && !st.quizMode) focusOn(opts.selected, true)
    }

    function patch(p) {
      if (p.opacity !== undefined) { st.opacity = clamp(p.opacity, 0.12, 1); st.preset = st.opacity < 0.45 ? 'xray' : (st.cutLeft ? 'sagittal' : 'custom') }
      if (p.split !== undefined) { st.split = clamp(p.split, 0, 1) }
      if (p.cutLeft !== undefined) { st.cutLeft = !!p.cutLeft }
      if (p.showLabels !== undefined) { st.showLabels = !!p.showLabels }
    }

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let dragging = false, panning = false, lastX = 0, lastY = 0, moved = 0

    const dom = renderer.domElement
    dom.style.touchAction = 'none'
    dom.style.cursor = 'grab'

    const getHitId = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect()
      if (!rect.width || !rect.height) return -1
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickables, false).filter(h => {
        if (!h.object.visible) return false
        if (h.object.parent === leftHemiGroup && !leftHemiGroup.visible) return false
        if (st.opacity < 0.45 && h.object.userData.isCortex) return false
        return true
      })
      if (hits.length) return hits[0].object.userData.id
      if (st.opacity < 0.45) {
        const allHits = raycaster.intersectObjects(pickables, false).filter(h => h.object.visible && !(h.object.parent === leftHemiGroup && !leftHemiGroup.visible))
        if (allHits.length) return allHits[0].object.userData.id
      }
      return -1
    }

    const onPointerDown = e => {
      dragging = true
      panning = e.button === 2 || e.shiftKey
      lastX = e.clientX; lastY = e.clientY; moved = 0
      dom.style.cursor = 'grabbing'
      dom.setPointerCapture?.(e.pointerId)
    }
    const onPointerMove = e => {
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY
        moved += Math.hypot(dx, dy)
        lastX = e.clientX; lastY = e.clientY
        if (panning) {
          cam.tPanX = clamp(cam.tPanX - dx * 0.004, -1.2, 1.2)
          cam.tPanY = clamp(cam.tPanY + dy * 0.004, -1.0, 1.0)
        } else {
          cam.tTheta -= dx * 0.0085
          cam.tPhi = clamp(cam.tPhi - dy * 0.0085, 0.16, Math.PI - 0.16)
        }
        return
      }
      const hit = getHitId(e.clientX, e.clientY)
      st.hovered = hit
      dom.style.cursor = hit >= 0 ? 'pointer' : 'grab'
    }
    const onPointerUp = e => {
      if (!dragging) return
      dragging = false
      dom.style.cursor = st.hovered >= 0 ? 'pointer' : 'grab'
      if (moved < 6) {
        const hit = getHitId(e.clientX, e.clientY)
        if (hit >= 0) initial.onSelect?.(hit)
      }
    }
    const onPointerLeave = () => { if (!dragging) st.hovered = -1 }
    const onWheel = e => {
      if(!e.altKey)return
      e.preventDefault()
      cam.tR = clamp(cam.tR + e.deltaY * 0.0032, 2.9, 7.2)
    }
    const onDblClick = () => applyPreset(st.preset === 'custom' ? 'left' : st.preset)
    const onContextMenu = e => e.preventDefault()

    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointerleave', onPointerLeave)
    dom.addEventListener('wheel', onWheel, { passive: false })
    dom.addEventListener('dblclick', onDblClick)
    dom.addEventListener('contextmenu', onContextMenu)

    function resize() {
      const w = Math.max(240, canvasHost.clientWidth)
      const h = Math.max(260, canvasHost.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvasHost)

    let rafId = 0
    const tmpV = new THREE.Vector3()
    const baseColor = new THREE.Color()
    const weakColor = new THREE.Color('#f06074')
    const okColor = new THREE.Color('#27b387')
    const wrongColor = new THREE.Color('#eb5769')
    const emSelected = new THREE.Color('#375b88')
    const emHover = new THREE.Color('#274366')
    const emBlack = new THREE.Color(0x000000)
    const emOk = new THREE.Color('#137a58')
    const emWrong = new THREE.Color('#a62436')

    function frame(now) {
      if (disposed) return
      rafId = requestAnimationFrame(frame)
      const t = now * 0.001

      const k = 0.14
      cam.theta += (cam.tTheta - cam.theta) * k
      cam.phi += (cam.tPhi - cam.phi) * k
      cam.r += (cam.tR - cam.r) * k
      cam.panX += (cam.tPanX - cam.panX) * k
      cam.panY += (cam.tPanY - cam.panY) * k
      anim.opacity += (st.opacity - anim.opacity) * 0.14
      anim.split += (st.split - anim.split) * 0.14

      const sinP = Math.sin(cam.phi)
      camera.position.set(
        cam.panX + cam.r * sinP * Math.sin(cam.theta),
        cam.panY + cam.r * Math.cos(cam.phi),
        cam.r * sinP * Math.cos(cam.theta)
      )
      camera.lookAt(cam.panX, cam.panY + 0.02, 0)

      brainRoot.position.y = 0.18 + Math.sin(t * 1.1) * 0.012

      leftHemiGroup.visible = !st.cutLeft
      const sep = anim.split * 1.02
      leftHemiGroup.position.z = sep
      rightHemiGroup.position.z = st.cutLeft ? 0 : -sep

      const dark = document.documentElement.dataset.theme === 'dark'
      hemiLight.intensity = dark ? 0.96 : 1.12
      keyLight.intensity = dark ? 1.56 : 1.42

      const pulse = 0.5 + 0.5 * Math.sin(t * 3.8)
      const cortexTranslucent = anim.opacity < 0.96

      for (const info of BRAIN_STRUCTURES) {
        const meshes = meshMap.get(info.id)
        if (!meshes) continue
        const isSel = !st.quizMode && st.selected === info.id
        const isHov = st.hovered === info.id
        const isWeak = !st.quizMode && !!st.weak[info.id]
        const isQuizOk = st.quizMode && st.quizCorrectId === info.id
        const isQuizWrong = st.quizMode && st.quizWrongId === info.id

        for (const m of meshes) {
          const mat = m.material
          const isCortex = m.userData.isCortex

          if (isQuizOk) baseColor.copy(okColor)
          else if (isQuizWrong) baseColor.copy(wrongColor)
          else if (isWeak) baseColor.copy(weakColor)
          else baseColor.set(info.color)

          mat.color.lerp(baseColor, 0.25)

          if (isQuizOk) {
            mat.emissive.copy(emOk); mat.emissiveIntensity = 0.55 + pulse * 0.35
          } else if (isQuizWrong) {
            mat.emissive.copy(emWrong); mat.emissiveIntensity = 0.55
          } else if (isSel) {
            mat.emissive.copy(emSelected); mat.emissiveIntensity = 0.30 + pulse * 0.20
          } else if (isHov) {
            mat.emissive.copy(emHover); mat.emissiveIntensity = 0.26
          } else {
            mat.emissive.copy(emBlack); mat.emissiveIntensity = 0
          }

          if (isCortex) {
            const targetOp = isSel && cortexTranslucent ? Math.min(0.82, anim.opacity + 0.38) : anim.opacity
            mat.transparent = targetOp < 0.98
            mat.opacity = targetOp
            mat.depthWrite = targetOp >= 0.72
            m.renderOrder = mat.transparent ? 6 : 2
          } else {
            mat.transparent = false
            mat.opacity = 1
            mat.depthWrite = true
          }
        }
      }

      const showArc = !st.cutLeft && !st.quizMode && (st.selected === 12 || st.selected === 13)
      arcuateMesh.visible = showArc
      if (showArc) arcuateMat.opacity = 0.62 + pulse * 0.32

      renderer.render(scene, camera)

      // Project & gently de-overlap 3D floating labels
      if (labelLayer) {
        const w = canvasHost.clientWidth, h = canvasHost.clientHeight
        const showPins = st.showLabels && !st.quizMode
        labelLayer.hidden = !showPins
        if (showPins) {
          const deepView = st.cutLeft || anim.opacity < 0.65 || anim.split > 0.35
          const facingLeft = camera.position.z >= -0.35
          const visiblePins = []

          for (const info of BRAIN_STRUCTURES) {
            const pin = labelNodes.get(info.id)
            if (!pin) continue
            // Context-aware visibility: exterior view shows outer lobes + left language; deep/cut view prioritizes deep structures
            const okDeep = !info.deep || deepView
            const okLang = info.group !== 'language' || (!st.cutLeft && !deepView && facingLeft)
            // In translucent xray mode, keep outer cortex pins uncluttered (only show selected cortex or deep/hindbrain)
            const okXrayCortex = !(anim.opacity < 0.55 && !st.cutLeft && info.group === 'cortex' && st.selected !== info.id)
            if (!okDeep || !okLang || !okXrayCortex) { pin.hidden = true; continue }

            let [ax, ay, az] = info.anchor
            if (info.group === 'cortex') {
              if (st.cutLeft) az = -Math.abs(az) * 0.35
              else az = (facingLeft ? Math.abs(az) : -Math.abs(az)) + (facingLeft ? sep : -sep)
            } else if (info.group === 'language') {
              az = Math.abs(az) + sep
            }
            tmpV.set(ax, ay + brainRoot.position.y, az)
            const distToCam = tmpV.distanceTo(camera.position)
            tmpV.project(camera)
            if (tmpV.z > 1) { pin.hidden = true; continue }

            const sx = (tmpV.x * 0.5 + 0.5) * w
            const sy = (-tmpV.y * 0.5 + 0.5) * h
            if (sx < 26 || sx > w - 26 || sy < 20 || sy > h - 38) { pin.hidden = true; continue }
            visiblePins.push({ pin, info, sx, sy, distToCam })
          }

          // Light 2D repulsion so adjacent labels never cover each other
          for (let pass = 0; pass < 4; pass++) {
            for (let i = 0; i < visiblePins.length; i++) {
              for (let j = i + 1; j < visiblePins.length; j++) {
                const a = visiblePins[i], b = visiblePins[j]
                const dx = b.sx - a.sx, dy = b.sy - a.sy
                if (Math.abs(dx) < 76 && Math.abs(dy) < 28) {
                  const push = (28 - Math.abs(dy)) * 0.52
                  const dir = dy >= 0 ? 1 : -1
                  a.sy = clamp(a.sy - dir * push, 22, h - 42)
                  b.sy = clamp(b.sy + dir * push, 22, h - 42)
                }
              }
            }
          }

          for (const item of visiblePins) {
            const { pin, info, sx, sy, distToCam } = item
            pin.hidden = false
            pin.style.left = sx.toFixed(1) + 'px'
            pin.style.top = sy.toFixed(1) + 'px'
            pin.classList.toggle('active', st.selected === info.id)
            pin.classList.toggle('weak', !!st.weak[info.id])
            pin.style.opacity = st.selected === info.id ? '1' : distToCam > cam.r + 0.55 ? '0.52' : '0.94'
            pin.style.zIndex = st.selected === info.id ? '4' : distToCam > cam.r ? '1' : '2'
          }
        }
      }
    }

    if (initial.preset) applyPreset(initial.preset, false)
    rafId = requestAnimationFrame(frame)

    activeInstance = {
      sync,
      patch,
      applyPreset,
      dispose() {
        disposed = true
        cancelAnimationFrame(rafId)
        ro.disconnect()
        dom.removeEventListener('pointerdown', onPointerDown)
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
        dom.removeEventListener('pointerleave', onPointerLeave)
        dom.removeEventListener('wheel', onWheel)
        dom.removeEventListener('dblclick', onDblClick)
        dom.removeEventListener('contextmenu', onContextMenu)
        scene.traverse(obj => {
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) obj.material.dispose()
        })
        renderer.dispose()
      }
    }
  }

  window.BRAIN_STRUCTURES = BRAIN_STRUCTURES
  window.mountBrain3D = mountBrain3D
  window.syncBrain3D = syncBrain3D
  window.unmountBrain3D = unmountBrain3D
  window.setBrain3DPreset = setBrain3DPreset
  window.setBrain3DState = setBrain3DState
})()
