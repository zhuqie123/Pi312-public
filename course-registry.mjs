import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const psychOutline=JSON.parse(readFileSync(new URL('./outline.json',import.meta.url),'utf8'))

const mkOut=spec=>spec.map(([name,chaps])=>({
 name,
 chapters:chaps.map(([cname,secs])=>({name:cname,page:1,sections:secs||[]}))
}))

export const UNIVERSAL_RUBRICS={
 概念简答:{full:10,brief:'满分 10 分 · 上位定义 1–2 分 · 核心分点标题 3–4 分 · 机制/条件展开 4–5 分（按意踩点，对比题须含相同点与分维度差异）'},
 材料与案例分析:{full:25,brief:'满分 25 分 · 核心原理/法条/理论定位 6–8 分 · 机制阐释 6–7 分 · 紧扣材料原句逐条分析 10–12 分（只背理论不贴材料扣光材料分）'},
 论述与综合设计:{full:25,brief:'满分 25 分 · 论点/假设与框架 4–5 分 · 分维度论证或方案设计 12–14 分 · 边界条件与总结 6–8 分'},
 计算推导与证明:{full:20,brief:'满分 20 分 · 条件与公式/定理选取 4–5 分 · 推导与代值步骤分 10–11 分（算错小数仍给公式步骤分） · 结论与边界检验 4–5 分'},
 英语写作:{full:20,brief:'满分 20 分 · 审题与要点完整 6 分 · 逻辑衔接与段落展开 6 分 · 词汇句式多样性与语法准确 8 分'}
}

// Built-in modular Course Packs (loaded on-demand via Course Registry — NEVER bulk-dumped into system prompt!)
export const BUILTIN_COURSES=[
 {
  id:'pub-politics',code:'101',name:'考研政治',shortName:'政治',category:'公共课',
  tagline:'马原 · 毛中特与新思想 · 史纲 · 思法 · 时政',
  subjects:['政治'],interactive:[],keywords:['政治','马原','唯物','辩证法','认识论','剩余价值','毛中特','史纲','思法','时政','肖四','肖八'],
  rubrics:{
   分析题:{full:10,brief:'满分 10 分 · 准确命中核心原理/政策论断 4 分 · 紧扣材料事实逐条阐释 4 分 · 方法论启示与总结 2 分'}
  },
  confusables:[
   ['主要矛盾 vs 矛盾的主要方面','主要矛盾管「做事情抓中心/抓重点」，矛盾主要方面管「看问题辨性质/主流支流」'],
   ['社会意识相对独立性 vs 社会存在决定社会意识','前者强调不同步与反作用，后者强调根源与归根到底的决定作用'],
   ['资本有机构成 vs 资本技术构成','技术构成看生产资料与劳动力实物比例，有机构成是由技术构成决定并反映其变化的价值构成 c:v']
  ],
  strategy:'客观题主攻马原原理辨析与史纲时间轴陷阱；分析题严格按「原理+材料映射+方法论」三段式踩点。',
  outline:mkOut([['政治',[['马克思主义基本原理',['唯物论与辩证法','认识论','唯物史观','政治经济学']],['毛中特与新思想',['核心理论','战略布局']],['中国近现代史纲要',['重要会议与转折','历史经验']],['思想道德与法治',['价值观','法治思维']],['形势与政策',['年度时政专题']]]]])
 },
 {
  id:'pub-english',code:'201/204',name:'考研英语（一/二）',shortName:'英语',category:'公共课',
  tagline:'长难句 · 阅读理解 · 新题型 · 翻译 · 大小作文',
  subjects:['英语'],interactive:[],keywords:['英语','英语一','英语二','阅读','完形','新题型','翻译','作文','长难句','主旨题','推理题','熟词僻义'],
  rubrics:{
   小作文:{full:10,brief:'满分 10 分 · 书信/告示格式与称呼落款 2 分 · 覆盖全部题干要点 4 分 · 语域得体与句式准确 4 分'},
   大作文:{full:20,brief:'满分 20 分 · 图画/图表精准描述与立意 5 分 · 原因/利弊双层论证 8 分 · 词汇句式多样性与语法准确 7 分'}
  },
  confusables:[
   ['例证题：论点 vs 例子本身','例证题永远选例子所证明的「前一句或段首核心论点」，绝不选就事论事描述例子细节的选项'],
   ['干扰项常见套路：偷换范围 vs 过度推理','正确项常为原文同义改写，含绝对化词(only/never/all)或因果倒置需高度警惕']
  ],
  strategy:'阅读先定位段落同义替换，排错项比选对项更稳；写作固定 3 套可迁移论证框架，严控语法硬伤。',
  outline:mkOut([['英语',[['词汇与长难句',['熟词僻义','从句与非谓语']],['阅读理解',['主旨题','推理题','态度题','例证题']],['新题型与完形',['逻辑衔接','复现关系']],['翻译与写作',['长句拆分','小作文书信','大作文图表/图画']]]]])
 },
 {
  id:'pub-math',code:'301/302/303',name:'考研数学（一/二/三）',shortName:'数学',category:'公共课',
  tagline:'高等数学 · 线性代数 · 概率论与数理统计',
  subjects:['数学'],interactive:['stats'],keywords:['数学','高数','微积分','极限','导数','中值定理','微分方程','级数','线代','矩阵','特征值','二次型','概率论','随机变量','假设检验'],
  rubrics:{
   计算与证明大题:{full:12,brief:'满分 12 分 · 关键定理/变换选型 3 分 · 核心推导与化简步骤 7 分（末尾算错仍给步骤分） · 最终结论与定义域检验 2 分'}
  },
  confusables:[
   ['连续 vs 可导 vs 可微（一元与多元）','一元中可导⇔可微⇒连续；多元中可微⇒连续且偏导存在，但偏导存在既不推连续也不推可微'],
   ['矩阵等价 vs 相似 vs 合同','等价看秩相同；相似看特征值与约当块（必等价）；实对称阵合同看正负惯性指数相同'],
   ['独立 vs 不相关（概率论）','独立⇒不相关；反之一般不成立，唯独二维正态分布中独立⇔不相关']
  ],
  strategy:'先识别题型触发条件（如出现 f(a)=f(b) 想罗尔，出现变限积分先求导），大题必须写清定理前提条件拿稳步骤分。',
  outline:mkOut([['数学',[['高等数学',['极限与连续','一元微积分','中值定理','多元微积分','微分方程','级数']],['线性代数',['行列式与矩阵','向量与方程组','特征值与二次型']],['概率论与数理统计',['随机变量与分布','数字特征','参数估计与假设检验']]]]])
 },
 {
  id:'408-cs',code:'408',name:'408 计算机学科专业基础',shortName:'408 计算机',category:'统考专业课',
  tagline:'数据结构 · 组成原理 · 操作系统 · 计算机网络',
  subjects:['数据结构','计算机组成原理','操作系统','计算机网络'],interactive:['stats'],
  keywords:['408','数据结构','链表','二叉树','AVL','红黑树','图','排序','组成原理','Cache','虚拟存储','流水线','CPU','操作系统','进程','线程','死锁','银行家','PV','分页','计网','TCP','UDP','IP','CIDR','路由','OSPF'],
  rubrics:{
   算法设计与复杂度:{full:15,brief:'满分 15 分 · 核心算法思想 4 分 · 关键数据结构与边界实现 8 分 · 时间与空间复杂度推导 3 分'},
   概念与原理简答:{full:10,brief:'满分 10 分 · 准确定义与工作机制 4 分 · 易混机制对比 4 分 · 典型场景应用 2 分'},
   综合应用与计算:{full:15,brief:'满分 15 分 · 地址划分/页表/调度/子网划分等步骤分 10 分 · 关键状态转换与最终结果 5 分'}
  },
  confusables:[
   ['进程 vs 线程','进程是资源分配基本单位（独立地址空间），线程是 CPU 调度基本单位（共享进程地址空间与文件）'],
   ['死锁 vs 饥饿','死锁需满足四个必要条件且至少涉及两个相互等待的进程；饥饿可仅发生在单个进程，常因调度不公平'],
   ['TCP 流量控制 vs 拥塞控制','流量控制看接收方窗口 rwnd（点对点防撑爆接收缓存）；拥塞控制看网络拥塞窗口 cwnd（全局防网络过载）'],
   ['Cache 全相联 vs 直接映射 vs 组相联','直接映射块冲突高但硬件简单；全相联利用率高但比较器贵；组相联折中，索引位=log2(组数)']
  ],
  strategy:'数据结构代码题优先用最优时间复杂度写清思想+复杂度拿保底高分；组原/计网计算题画清位宽与报文状态图。',
  outline:mkOut([
   ['数据结构',[['线性表',['顺序表','链表']],['栈、队列与数组',['栈应用','循环队列','稀疏矩阵']],['树与二叉树',['遍历与线索','BST与AVL','红黑树与B树','哈夫曼树']],['图',['存储结构','BFS与DFS','最小生成树','最短路径与拓扑排序']],['查找与排序',['折半与散列','内部排序对比','外部排序']]]],
   ['计算机组成原理',[['数据的表示与运算',['定点数补码','IEEE754浮点','ALU']],['存储系统',['Cache映射与替换','主存扩展','虚拟存储器']],['指令系统',['寻址方式','CISC与RISC']],['中央处理器 CPU',['数据通路','指令流水线与冒险']],['总线与 I/O 系统',['中断与DMA','总线仲裁']]]],
   ['操作系统',[['进程与线程',['状态转换','CPU调度算法','同步与互斥PV操作']],['死锁',['必要条件','银行家算法','预防与解除']],['内存管理',['分页与分段','页面置换算法','抖动与工作集']],['文件与设备管理',['索引节点与目录','磁盘调度算法','SPOOLing']]]],
   ['计算机网络',[['物理层与数据链路层',['香农定理','差错控制','CSMA/CD与交换机']],['网络层',['IPv4与CIDR子网划分','路由算法RIP/OSPF/BGP','ARP与ICMP']],['传输层',['UDP与TCP报文','三次握手与四次挥手','流量控制与拥塞控制']],['应用层',['DNS','HTTP','SMTP与FTP']]]]
  ])
 },
 {
  id:'312-psych',code:'312',name:'312 心理学专业基础综合',shortName:'312 心理学',category:'统考专业课',
  tagline:'普心 · 发心 · 教心 · 社心 · 实心 · 统计 · 测量（含 3D 脑模型）',
  subjects:['普通心理学','发展心理学','教育心理学','社会心理学','实验心理学','心理统计学','心理测量学'],
  interactive:['brain','psych','stats'],includePsychDemo:true,
  keywords:['312','普通心理学','发展心理学','教育心理学','社会心理学','实验心理学','心理统计学','心理测量学','海马','杏仁核','布洛卡','信号检测论','混合设计','信度','效度','皮亚杰','维果茨基','工作记忆'],
  rubrics:{
   概念简答:{full:10,brief:'满分 10 分 · 上位定义 1–2 分 · 核心分点标题 3–4 分 · 机制展开 4–5 分（对比题须含相同点与分维度对比）'},
   案例分析:{full:25,brief:'满分 25 分 · 核心理论定位 6–8 分 · 机制阐释 6–7 分 · 紧扣材料原句逐条分析 10–12 分'},
   实验设计:{full:25,brief:'满分 25 分 · 假设 2–3 分 · 设计类型 3–4 分 · 自/因变量操作定义 4–5 分 · 额外变量控制 5–6 分 · 程序与统计 8 分'},
   统计测量:{full:25,brief:'满分 25 分 · 假设 H0/H1 与前提 3–4 分 · 公式与代值步骤分 8–10 分 · 临界值与决策 5–6 分 · 心理学意义翻译 4–5 分'}
  },
  confusables:[
   ['负强化 vs 惩罚','负强化=撤除厌恶刺激→行为频率上升；惩罚=呈现厌恶或撤除愉快刺激→行为频率下降'],
   ['海马 vs 杏仁核','海马负责陈述性记忆巩固与空间地图（损伤致顺行性遗忘）；杏仁核负责恐惧/情绪加工与情绪记忆增强'],
   ['信度 vs 效度','信度=测量一致性/稳定性（必要不充分）；效度=测到想测构想的准确度（受系统误差影响）']
  ],
  strategy:'客观题主抓易混概念边界与经典实验范式；主观题严守「10分简答踩关键词 + 25分实验设计六步法 + 材料题逐句映射」。',
  outline:psychOutline
 },
 {
  id:'347-psych',code:'347',name:'347 应用心理专硕',shortName:'347 应用心理',category:'专硕/自命题',
  tagline:'普心 · 社心 · 人格 · 发心 · 临床与咨询 · 变态 · 管理 · 统计测量',
  subjects:['普通心理学','社会心理学','人格心理学','发展心理学','临床与咨询心理学','变态心理学','心理统计与测量'],
  interactive:['brain','psych','stats'],includePsychDemo:false,
  keywords:['347','应用心理','人格心理学','临床心理学','咨询心理学','变态心理学','管理心理学','CBT','精神分析','抑郁','焦虑'],
  rubrics:{
   名词解释:{full:5,brief:'满分 5 分 · 提出者/上位概念 1 分 · 核心定义与机制 3 分 · 举例或边界补充 1 分'},
   概念简答:UNIVERSAL_RUBRICS.概念简答,
   临床与案例分析:{full:25,brief:'满分 25 分 · 症状/理论评估定位 7 分 · 形成机制分析 6 分 · 结合个案线索的干预方案与伦理考量 12 分'}
  },
  confusables:[
   ['共情 vs 同情','共情是站在来访者参照系中准确理解并反馈其内心体验（保持专业边界）；同情是站在外部居高临下地怜悯'],
   ['特质论 vs 类型论','特质论认为人格是连续维度（如大五），个体仅程度不同；类型论将人格划分为离散类别']
  ],
  strategy:'紧密贴合目标院校真题偏好，强化个案概念化与咨询流派干预技术对比。',
  outline:mkOut([
   ['普通心理学',[['感知觉与记忆',['注意与意识','记忆系统']],['情绪动机与能力',['情绪理论','智力理论']]]],
   ['社会心理学',[['社会认知与归因',['图式与偏见','归因理论']],['态度与群体影响',['说服与从众','群体决策']]]],
   ['人格心理学',[['主要人格流派',['精神分析','特质论大五','人本与社会认知']]]],
   ['发展心理学',[['认知与社会性发展',['皮亚杰与维果茨基','依恋与自我同一性']]]],
   ['临床与咨询心理学',[['咨询流派与技术',['精神分析','CBT认知行为','来访者中心','伦理规范']]]],
   ['变态心理学',[['常见心理障碍鉴别',['心境障碍','焦虑与强迫','精神分裂症谱系']]]],
   ['心理统计与测量',[['研究方法与统计测量',['实验设计','假设检验','信效度评估']]]]
  ])
 },
 {
  id:'311-edu',code:'311',name:'311 教育学专业基础',shortName:'311 教育学',category:'统考专业课',
  tagline:'教育学原理 · 中教史 · 外教史 · 教育心理学 · 教育研究方法',
  subjects:['教育学原理','中国教育史','外国教育史','教育心理学','教育研究方法'],interactive:['stats'],
  keywords:['311','教育学原理','中国教育史','外国教育史','教育研究方法','辨析题','课程','德育','杜威','赫尔巴特','陶行知','蔡元培'],
  rubrics:{
   辨析题:{full:15,brief:'满分 15 分 · 先明确判断正误/片面 3 分 · 阐明核心概念与正确关系 8 分 · 指出命题错因或边界条件 4 分'},
   简答题:{full:15,brief:'满分 15 分 · 核心要点分条清晰 9 分 · 每条简要机制或史实展开 6 分'},
   分析论述题:{full:30,brief:'满分 30 分 · 理论定位与多维展开 14 分 · 紧扣材料/现实案例剖析 12 分 · 总结对策 4 分'}
  },
  confusables:[
   ['教育目的 vs 培养目标 vs 教学目标','从抽象到具体：国家总方向（教育目的）→ 各级各类学校（培养目标）→ 课堂具体行为（教学目标）'],
   ['赫尔巴特传统三中心 vs 杜威新三中心','前者教师/教材/课堂中心；后者儿童/经验/活动中心']
  ],
  strategy:'辨析题切忌模棱两可，首句表态+拆概念+立正确关系；中外教史用「时代背景→思想核心→制度/实践→评价」模板串联。',
  outline:mkOut([
   ['教育学原理',[['教育与社会/人的发展',['本质与功能','影响因素']],['教育目的与制度',['学制演变','培养目标']],['课程与教学',['课程理论','教学原则与方法']],['德育与师生关系',['德育规律','教师专业发展']]]],
   ['中国教育史',[['先秦与汉唐教育',['孔孟荀','太学与科举']],['宋元明清教育',['书院制度','朱熹与王守仁']],['近代教育改革',['洋务与维新','壬戌学制','陶行知与蔡元培']]]],
   ['外国教育史',[['古代与文艺复兴',['古希腊三哲','人文主义']],['欧美近代教育思想',['夸美纽斯','卢梭','赫尔巴特','杜威']],['现代欧美教育制度',['法案与改革']]]],
   ['教育心理学',[['学习理论',['行为','认知','建构','人本']],['学习动机与迁移',['自我效能','归因理论','迁移分类']],['知识建构与问题解决',['策略学习','品德形成']]]],
   ['教育研究方法',[['研究设计与抽样',['变量控制','抽样方法']],['量化与质性研究',['教育实验','问卷访谈','行动研究']]]]
  ])
 },
 {
  id:'333-edu',code:'333',name:'333 教育综合',shortName:'333 教育综合',category:'统考专业课',
  tagline:'教原 · 中教史 · 外教史 · 教育心理学（专硕统考）',
  subjects:['教育学原理','中国教育史','外国教育史','教育心理学'],interactive:[],
  keywords:['333','教育综合','教育专硕','论述题','教学原则','德育方法'],
  rubrics:{
   论述题:{full:20,brief:'满分 20 分 · 核心理论框架 8 分 · 结合一线中小学教学情境展开 8 分 · 辩证评价与建议 4 分'},
   材料分析题:UNIVERSAL_RUBRICS.材料与案例分析
  },
  confusables:[
   ['启发式教学 vs 注入式教学','本质区别不看是否提问，而看是否调动学生主动思考与建构']
  ],
  strategy:'333 强化背诵输出与中小学教学实践案例结合，名词/简答/论述三层踩点。',
  outline:mkOut([
   ['教育学原理',[['教育本质与功能',['社会发展','人的发展']],['课程教学与德育',['教学过程','德育原则']]]],
   ['中国教育史',[['古代与近代教育家',['孔子','孟子','荀子','蔡元培','陶行知']]]],
   ['外国教育史',[['欧美近代教育思潮',['夸美纽斯','卢梭','裴斯泰洛齐','赫尔巴特','杜威']]]],
   ['教育心理学',[['学习理论与动机',['联结与认知','建构主义','成就目标']]]]
  ])
 },
 {
  id:'306-med',code:'306',name:'306 临床医学综合能力',shortName:'306 临床医学',category:'统考专业课',
  tagline:'生理 · 生化 · 病理 · 内科 · 外科 · 临床人文',
  subjects:['生理学','生物化学','病理学','内科学','外科学','临床医学人文'],interactive:['brain','stats'],
  keywords:['306','临床医学','生理学','生物化学','病理学','内科学','外科学','动作电位','心衰','COPD','休克','病例'],
  rubrics:{
   机制简答:{full:10,brief:'满分 10 分 · 生理/病理核心通路 5 分 · 关键调控环节与临床意义 5 分'},
   临床病例分析:{full:25,brief:'满分 25 分 · 主诊断与诊断依据 8 分 · 鉴别诊断要点 6 分 · 进一步检查与首选治疗原则 11 分'}
  },
  confusables:[
   ['左心衰 vs 右心衰','左心衰看肺循环淤血（劳力性呼吸困难/粉红色泡沫痰）；右心衰看体循环淤血（颈静脉怒张/肝大/下肢水肿）'],
   ['低渗性 vs 高渗性脱水','低渗失钠>失水（易休克、口渴不明显）；高渗失水>失钠（口渴剧烈、脑细胞脱水）']
  ],
  strategy:'围绕「机制→临床表现→金标准检查→首选治疗」四段链路串联基础与临床学科。',
  outline:mkOut([
   ['生理学',[['细胞基本功能',['跨膜转运','动作电位']],['循环与呼吸',['心动周期','通气与换气']],['神经与内分泌',['突触传递','下丘脑-垂体轴']]]],
   ['生物化学',[['生物大分子与酶',['蛋白质结构','酶动力学']],['物质代谢',['糖酵解与三羧酸循环','脂质与氨基酸代谢']],['基因信息传递',['复制','转录与翻译']]]],
   ['病理学',[['损伤修复与炎症',['变性坏死','炎症介质']],['肿瘤与系统病理',['良恶性鉴别','心血管/呼吸/消化病理']]]],
   ['内科学',[['呼吸与循环系统',['COPD与哮喘','心衰与冠心病']],['消化泌尿与内分泌',['肝硬化','肾病综合征','糖尿病']]]],
   ['外科学',[['外科总论',['无菌术','水电解质酸碱平衡','休克']],['普外与骨科',['急腹症','骨折并发症']]]],
   ['临床医学人文',[['医学伦理与医患沟通',['知情同意','执业法规']]]]
  ])
 },
 {
  id:'law-master',code:'398/498',name:'法律硕士联考',shortName:'法律硕士',category:'统考专业课',
  tagline:'刑法 · 民法 · 法理学 · 宪法学 · 中国法制史',
  subjects:['刑法学','民法学','法理学','中国宪法学','中国法制史'],interactive:[],
  keywords:['法硕','刑法','民法','法理学','宪法','法制史','犯罪构成','共同犯罪','物权','合同','侵权','法条分析'],
  rubrics:{
   概念与法条简答:{full:10,brief:'满分 10 分 · 准确法学定义/构成要件 5 分 · 分点特征或适用条件 5 分'},
   法条分析题:{full:10,brief:'满分 10 分 · 立法目的与法条含义 3 分 · 核心构成要素拆解 5 分 · 特殊情形与司法适用 2 分'},
   案例分析题:{full:15,brief:'满分 15 分 · 准确定罪/定性结论 4 分 · 构成要件与法理依据 7 分 · 紧扣案情事实逐项分析 4 分'},
   论述题:{full:15,brief:'满分 15 分 · 中心法理观明确 4 分 · 多维度法理展开与制度联系 8 分 · 逻辑严谨表达规范 3 分'}
  },
  confusables:[
   ['间接故意 vs 过于自信过失','认识因素均预见危害可能；意志因素不同——间接故意是放任结果发生，过于自信过失是轻信能够避免'],
   ['善意取得 vs 无权处分合同效力','无权处分合同本身原则有效；善意取得决定物权是否转移（需无权处分+善意+合理价格+交付/登记）']
  ],
  strategy:'案例题先给明确结论（罪名/效力/责任），再按构成要件逐条套案情事实，绝不跳过要件直接感性判断。',
  outline:mkOut([
   ['刑法学',[['犯罪构成与未完成形态',['主客观要件','预备/未遂/中止']],['共同犯罪与罪数',['主从犯','想象竞合与吸收犯']],['分则高频罪名',['侵犯人身/财产罪','贪污贿赂罪']]]],
   ['民法学',[['总则与民事法律行为',['效力瑕疵','代理与诉讼时效']],['物权与担保',['物权变动','抵押与质押']],['合同与侵权责任',['违约责任','过错与无过错侵权']]]],
   ['法理学',[['法的本体与运行',['法律渊源','法律解释与推理']],['法治与法律关系',['权利义务','法律责任']]]],
   ['中国宪法学',[['基本制度与公民权利',['平等权','选举制度']],['国家机构',['全国人大','国务院与监察委']]]],
   ['中国法制史',[['古代法制演变',['唐律疏议','明清律例']],['近代宪政与修律',['清末修律','民国法制']]]]
  ])
 },
 {
  id:'431-finance',code:'431',name:'431 金融学综合',shortName:'431 金融',category:'专硕/自命题',
  tagline:'货币金融学 · 国际金融 · 公司理财 · 投资学',
  subjects:['货币金融学','国际金融','公司理财','投资学'],interactive:['stats'],
  keywords:['431','金融','货币银行','利率','IS-LM','汇率','国际收支','NPV','CAPM','MM定理','期权','债券','有效市场'],
  rubrics:{
   概念简答:UNIVERSAL_RUBRICS.概念简答,
   金融计算题:{full:15,brief:'满分 15 分 · 财务/定价模型公式与符号定义 5 分 · 现金流折现或 CAPM/WACC 计算步骤 7 分 · 决策含义解释 3 分'},
   热点材料论述:UNIVERSAL_RUBRICS.论述与综合设计
  },
  confusables:[
   ['货币政策传导：利率渠道 vs 信贷渠道','利率渠道看降息降低融资成本刺激投资；信贷渠道看银行可贷资金与企业资产负债表净值变化'],
   ['系统性风险 vs 非系统性风险','非系统性风险可通过多元化分散；系统性风险不可分散，由 β 衡量并在 CAPM 中获得风险溢价']
  ],
  strategy:'公司理财与投资学重模型公式+步骤分；货金与国金重传导机制图+当年金融热点联动。',
  outline:mkOut([
   ['货币金融学',[['货币、利率与金融市场',['利率期限结构','金融工具']],['商业银行与中央银行',['货币创造乘数','货币政策工具与传导']]]],
   ['国际金融',[['汇率决定理论',['购买力平价','利率平价','蒙代尔-弗莱明模型']],['国际收支与金融危机',['调节机制','汇率制度']]]],
   ['公司理财',[['资本预算与估值',['NPV与IRR','自由现金流折现']],['资本结构与股利',['MM定理','WACC','权衡与优序融资']]]],
   ['投资学',[['资产组合与定价',['马科维茨前沿','CAPM与APT','有效市场假说']],['固定收益与衍生品',['久期与凸度','期货与BS期权定价']]]]
  ])
 },
 {
  id:'199-mgmt',code:'199',name:'199 管理类联考综合能力',shortName:'199 管综',category:'统考专业课',
  tagline:'管综数学 · 形式与论证逻辑 · 论证有效性分析 · 论说文',
  subjects:['管综数学','逻辑推理','联考写作'],interactive:[],
  keywords:['199','管综','逻辑','充分必要','削弱','加强','论证有效性分析','论说文','MBA','MPAcc'],
  rubrics:{
   论证有效性分析:{full:30,brief:'满分 30 分 · 精准找出 4 处核心逻辑漏洞 12 分 · 逐条指出推理跳跃与反例剖析 12 分 · 结构流畅语言克制 6 分'},
   论说文:{full:35,brief:'满分 35 分 · 准确审题立意不跑题 10 分 · 分论点层次清晰论据贴切 15 分 · 语言表达与结构完整 10 分'}
  },
  confusables:[
   ['必要条件 vs 充分条件（逻辑翻译）','「只要A就B」=A→B；「只有A才B」=B→A；「除非A否则不B」=B→A'],
   ['论证有效性分析 vs 论说文','前者只做“挑错推理漏洞”不发表自己主张；后者围绕材料核心立意正面立论展开']
  ],
  strategy:'严控 180 分钟时间分配（数学55m + 逻辑55m + 两篇写作60m + 涂卡10m），逻辑先辨题型再套规则。',
  outline:mkOut([
   ['管综数学',[['算术与代数',['应用题','方程不等式','数列']],['几何与数据分析',['平面解析几何','排列组合与概率']]]],
   ['逻辑推理',[['形式逻辑',['假言命题','三段论','分析推理']],['论证逻辑',['加强削弱','假设解释','谬误识别']]]],
   ['联考写作',[['论证有效性分析',['偷换概念','以偏概全','不当类比','强加因果']],['论说文',['审题立意','管理与商业辩证论证']]]]
  ])
 }
]

const safeId=s=>String(s||'').toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36)

export function createCourseRegistry({dir=''}={}){
 const customDir=dir?join(dir,'agent','courses'):''
 if(customDir)mkdirSync(customDir,{recursive:true,mode:0o700})

 function loadCustom(){
  if(!customDir||!existsSync(customDir))return []
  const list=[]
  for(const f of readdirSync(customDir)){
   if(!f.endsWith('.json'))continue
   try{
    const obj=JSON.parse(readFileSync(join(customDir,f),'utf8'))
    if(obj?.id&&obj?.name)list.push({...obj,source:'自定义'})
   }catch{}
  }
  return list
 }

 function listAll(){
  const map=new Map()
  for(const c of BUILTIN_COURSES)map.set(c.id,{...c,source:'预装'})
  for(const c of loadCustom())map.set(c.id,c)
  return [...map.values()]
 }

 function get(id){
  const q=String(id||'').trim().toLowerCase()
  const all=listAll()
  return all.find(c=>c.id.toLowerCase()===q||c.code?.toLowerCase()===q||c.name.toLowerCase()===q||c.shortName?.toLowerCase()===q)||null
 }

 function saveCustom(pack){
  if(!customDir)throw Error('未配置课程包存储目录')
  const id=safeId(pack.id||pack.code||pack.name)||('custom-'+Date.now().toString(36))
  const name=String(pack.name||'').trim().slice(0,48)
  if(!name)throw Error('请提供课程包名称')
  const subjects=Array.isArray(pack.subjects)?[...new Set(pack.subjects.map(x=>String(x||'').trim().slice(0,24)).filter(Boolean))].slice(0,12):[name]
  if(!subjects.length)throw Error('请至少提供 1 门学科')
  const clean={
   id,
   code:String(pack.code||'自命题').trim().slice(0,16),
   name,
   shortName:String(pack.shortName||name.replace(/[（(][^）)]*[）)]/g,'').trim().slice(0,12)).trim().slice(0,16),
   category:String(pack.category||'专硕/自命题').trim().slice(0,16),
   tagline:String(pack.tagline||subjects.join(' · ')).trim().slice(0,80),
   subjects,
   interactive:Array.isArray(pack.interactive)?pack.interactive:[],
   keywords:Array.isArray(pack.keywords)?pack.keywords.slice(0,24):subjects,
   rubrics:pack.rubrics&&typeof pack.rubrics==='object'&&Object.keys(pack.rubrics).length?pack.rubrics:UNIVERSAL_RUBRICS,
   confusables:Array.isArray(pack.confusables)?pack.confusables.slice(0,20):[],
   strategy:String(pack.strategy||'紧扣真题高频考点，讲授必做易混概念区分，主观题按采分点输出。').trim().slice(0,300),
   outline:Array.isArray(pack.outline)&&pack.outline.length?pack.outline:subjects.map(s=>({
    name:s,
    chapters:[
     {name:'核心概念与易混边界',page:1,sections:['基本定义','高频易混辨析']},
     {name:'核心理论与方法应用',page:1,sections:['典型模型','案例与计算']},
     {name:'历年真题与主观题突破',page:1,sections:['高频考点','采分点训练']}
    ]
   }))
  }
  writeFileSync(join(customDir,id+'.json'),JSON.stringify(clean,null,2)+'\n','utf8')
  return {...clean,source:'自定义'}
 }

 // Progressive Disclosure slice loader — returns ONLY the requested slice so context stays tiny!
 function loadSlice(id,section='overview'){
  if(id==='list'||section==='list'){
   return {
    totalInstalled:listAll().length,
    courses:listAll().map(({id:cid,code,name,shortName,category,subjects,source})=>({id:cid,code,name,shortName,category,subjects,source}))
   }
  }
  const c=get(id)
  if(!c)throw Error('未找到课程包「'+id+'」，可调用 load_course_pack(courseId="list") 查看全部已安装课程包')
  if(section==='syllabus'){
   return {id:c.id,name:c.name,outline:c.outline.map(s=>({subject:s.name,chapters:s.chapters.map(ch=>ch.name+(ch.sections?.length?'（'+ch.sections.slice(0,4).join('/')+'）':''))}))}
  }
  if(section==='rubrics')return {id:c.id,name:c.name,rubrics:c.rubrics}
  if(section==='confusables')return {id:c.id,name:c.name,confusables:c.confusables||[]}
  if(section==='strategy')return {id:c.id,name:c.name,strategy:c.strategy,subjects:c.subjects}
  return {
   id:c.id,code:c.code,name:c.name,category:c.category,subjects:c.subjects,
   strategy:c.strategy,
   rubricNames:Object.keys(c.rubrics||{}),
   chapterCount:c.outline.reduce((a,s)=>a+(s.chapters?.length||0),0),
   confusablesCount:(c.confusables||[]).length
  }
 }

 // Turn-scoped router: detects which mounted course(s) & subject(s) match the user's current query/canvas
 function routeForTurn({mountedIds=[],subjects=[],queryText='',uiContext=null,activeSubject=''}){
  const mounted=mountedIds.map(get).filter(Boolean)
  const hay=[queryText||'',uiContext?.summary||'',uiContext?.canvas||'',activeSubject||''].join(' ').toLowerCase()
  const directSubjects=[]
  if(activeSubject&&subjects.includes(activeSubject))directSubjects.push(activeSubject)
  for(const s of subjects){
   if(directSubjects.includes(s))continue
   const sl=s.toLowerCase()
   const core=sl.replace(/心理学|学科|综合|基础|原理|管理/g,'').trim()
   if(hay.includes(sl)||(core.length>=2&&hay.includes(core)))directSubjects.push(s)
  }
  const focusCourses=[]
  for(const c of mounted){
   const hitSubj=c.subjects.some(s=>directSubjects.includes(s))
   const hitKw=(c.keywords||[]).some(k=>k.length>=2&&hay.includes(k.toLowerCase()))
   if(hitSubj||hitKw||hay.includes(c.id.toLowerCase())||hay.includes(c.shortName.toLowerCase()))focusCourses.push(c)
  }
  const pickedCourses=focusCourses.slice(0,2)
  // Keep focusSubjects tightly scoped: if direct subject(s) matched, do NOT pad with unrelated sibling subjects!
  const focusSubjects=directSubjects.length
   ? directSubjects.slice(0,3)
   : [...new Set(pickedCourses.flatMap(c=>c.subjects))].slice(0,3)
  return {
   mounted,
   focusCourses:pickedCourses,
   focusSubjects,
   directSubjects:directSubjects.slice(0,3),
   allowedSubjects:directSubjects.length
    ? directSubjects.slice(0,3)
    : [...new Set(pickedCourses.flatMap(c=>c.subjects))]
  }
 }

 function catalogFootprintChars(){
  return listAll().reduce((acc,c)=>acc+JSON.stringify({outline:c.outline,rubrics:c.rubrics,confusables:c.confusables,strategy:c.strategy}).length,0)
 }

 return {listAll,get,saveCustom,loadSlice,routeForTurn,catalogFootprintChars}
}
