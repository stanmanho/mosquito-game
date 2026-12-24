// Species, perks, stages, ranks.
export const SPECIES = [
  {
    id: 'culex', name: '家蚊', latin: 'Culex pipiens', tag: '平衡型',
    desc: '最常見的夜行刺客。各項能力平均，適合新手。',
    body: 0x8a6a48, accent: 0xc7a77a, stripe: null, wingSpots: false,
    stats: { speed: 1.0, agility: 1.0, hp: 100, stealth: 1.0, suck: 1.0, size: 1.0 },
    skill: { id: 'silent', name: '靜音滑翔', cd: 12, dur: 5, desc: '5 秒內完全無聲，人類聽不到你。' },
  },
  {
    id: 'albopictus', name: '白線斑蚊', latin: 'Aedes albopictus', tag: '敏捷型',
    desc: '黑白條紋的閃電殺手。速度快、轉向靈活，但很脆弱。',
    body: 0x17171b, accent: 0xf2f2f2, stripe: 0xf2f2f2, wingSpots: false,
    stats: { speed: 1.28, agility: 1.35, hp: 80, stealth: 0.9, suck: 1.05, size: 0.9 },
    skill: { id: 'dash', name: '疾風衝刺', cd: 7, dur: 0.6, desc: '爆發衝刺並短暫無敵。' },
  },
  {
    id: 'anopheles', name: '瘧蚊', latin: 'Anopheles', tag: '潛行型',
    desc: '翅膀帶斑點的幽靈。振翅極輕，唾液含麻醉成分。',
    body: 0x5b4a3a, accent: 0xb59a78, stripe: null, wingSpots: true,
    stats: { speed: 0.95, agility: 1.0, hp: 90, stealth: 1.5, suck: 0.95, size: 0.95 },
    skill: { id: 'numb', name: '麻醉注射', cd: 14, dur: 6, desc: '6 秒內叮咬完全不痛。' },
  },
  {
    id: 'midge', name: '小黑蚊', latin: 'Forcipomyia taiwana', tag: '微型奇癢',
    desc: '只有芝麻大的黑色駝背小蟲。小到很難被看見、更難被拍中，但飛不快、怕風，一口吸得少。被牠叮過的地方會癢到抓狂。',
    body: 0x0d0d10, accent: 0x6a6a74, stripe: null, wingSpots: false, midge: true, tiny: true,
    stats: { speed: 0.9, agility: 1.45, hp: 80, stealth: 1.45, suck: 0.85, size: 0.62 },
    skill: { id: 'itch', name: '奇癢毒液', cd: 13, dur: 7, desc: '7 秒內叮過的地方會奇癢無比：你一離開，人類就停下所有動作狂抓癢 3.5 秒，警戒大降。' },
    passive: '被動：手掌難以拍中（判定範圍 −30%），但風會把你吹得更遠。',
  },
  {
    id: 'aegypti', name: '埃及斑蚊', latin: 'Aedes aegypti', tag: '吸血狂',
    desc: '背上有銀色豎琴紋。吸血速度驚人，貪得無厭。',
    body: 0x1e1a1a, accent: 0xd9d9d9, stripe: 0xd9d9d9, wingSpots: false, lyre: true,
    stats: { speed: 1.1, agility: 1.15, hp: 90, stealth: 1.0, suck: 1.55, size: 0.95 },
    skill: { id: 'frenzy', name: '狂暴吸血', cd: 15, dur: 4, desc: '4 秒內吸血速度 ×3。' },
    unlock: { stage: 0, rank: 'B', text: '第 1 關取得 B 級以上' },
  },
  {
    id: 'giant', name: '巨型變異蚊', latin: 'Toxorhynchites mutant', tag: '坦克型',
    desc: '突變的巨大品種，金屬藍綠外殼。皮厚血多，但又大又吵。',
    body: 0x1d4a5a, accent: 0x7fe0d0, stripe: 0x3a8f9a, wingSpots: false, metallic: true,
    stats: { speed: 0.86, agility: 0.82, hp: 170, stealth: 0.7, suck: 1.3, size: 1.45 },
    skill: { id: 'shell', name: '幾丁裝甲', cd: 16, dur: 8, desc: '8 秒內抵擋一次致命攻擊。' },
    unlock: { stage: 1, rank: 'A', text: '第 2 關取得 A 級以上' },
  },
  {
    id: 'phantom', name: '幻影蚊', latin: 'Culicidae spectra', tag: '傳說',
    desc: '傳說中的半透明蚊子。可以完全隱形。',
    body: 0x6a5aa8, accent: 0xd8ccff, stripe: null, wingSpots: false, ghost: true,
    stats: { speed: 1.2, agility: 1.2, hp: 100, stealth: 1.6, suck: 1.25, size: 1.0 },
    skill: { id: 'cloak', name: '光學迷彩', cd: 14, dur: 5, desc: '5 秒內隱形，人類看不見也打不準。' },
    unlock: { stage: 2, rank: 'S', text: '第 3 關取得 S 級以上' },
  },
  {
    id: 'mama', name: '台灣媽蚊', latin: 'Culex mater formosana', tag: '最強',
    desc: '傳說中最強的蚊子，頂著一顆媽媽的頭。飛得快、血超多、一口吸超大口。全家人看到她都會自動立正站好。',
    body: 0x5a1830, accent: 0xff8fb4, stripe: 0xff8fb4, wingSpots: false, face: 'mom',
    stats: { speed: 1.3, agility: 1.35, hp: 190, stealth: 1.35, suck: 1.6, size: 1.1 },
    skill: { id: 'roar', name: '媽媽怒吼', cd: 16, dur: 4, desc: '大吼一聲「通通給我站好！」：附近的人類嚇呆 4 秒，蜻蜓、青蛙、壁虎等天敵也不敢靠近。' },
    unlock: { stage: 5, cleared: true, text: '打敗魔王「爸爸」' },
  },
];

export const PERKS = [
  { id: 'speed', name: '強化翅肌', desc: '飛行速度 +12%', icon: '翅' },
  { id: 'stealth', name: '消音翅膜', desc: '嗡嗡聲 −25%，更難被發現', icon: '靜' },
  { id: 'numb', name: '麻醉唾液', desc: '叮咬痛感 −25%', icon: '麻' },
  { id: 'armor', name: '幾丁質甲殼', desc: '最大生命 +30 並完全回復', icon: '甲' },
  { id: 'suck', name: '強力口器', desc: '吸血速度 +25%', icon: '吸' },
  { id: 'dodge', name: '反射神經', desc: '閃避冷卻 −30%，閃避距離 +20%', icon: '閃' },
  { id: 'skill', name: '基因活化', desc: '技能冷卻 −30%', icon: '技' },
  { id: 'regen', name: '血液再生', desc: '吸血時持續回復生命', icon: '癒' },
  { id: 'resist', name: '毒素抗性', desc: '蚊香、殺蟲劑傷害 −45%', icon: '抗' },
  { id: 'insul', name: '絕緣體毛', desc: '電擊傷害 −40%、捕蚊燈吸力 −50%', icon: '絕' },
  { id: 'stamina', name: '高效代謝', desc: '衝刺體力 +50%、回復更快', icon: '能' },
  { id: 'sense', name: '敏銳感官', desc: '危險預警提早 0.15 秒', icon: '感' },
];

export const RANKS = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
export const RANK_TITLES = {
  D: '被拍扁的蚊子', C: '菜鳥蚊', B: '熟練吸血者', A: '精英獵手',
  S: '蚊中之王', SS: '暗夜吸血鬼', SSS: '傳說・蚊神',
};
export const RANK_MULT = [0, 1.0, 1.7, 2.4, 3.1, 3.8, 4.6]; // × stage base score

export const STAGES = [
  {
    id: 'bedroom', name: '臥室・深夜', practice: true, sub: '熟睡的人類。小心翻身與蚊香。',
    time: 150, target: 120, ambient: 'night', difficulty: 0,
    hazards: ['蚊香', '電風扇', '捕蚊燈', '睡夢揮手'],
  },
  {
    id: 'living', name: '客廳・追劇', practice: true, sub: '清醒的人類，手邊有電蚊拍與殺蟲劑。',
    time: 160, target: 130, ambient: 'tv', difficulty: 1,
    hazards: ['電蚊拍', '殺蟲劑', '拍手', '捕蚊燈', '電風扇'],
  },
  {
    id: 'study', name: '書房・熬夜電競', practice: true, sub: '高度警戒的玩家。牆上有壁虎、角落有蜘蛛網。',
    time: 170, target: 150, ambient: 'pc', difficulty: 2,
    hazards: ['壁虎', '蜘蛛網', '冷氣', '電蚊拍', '殺蟲劑', '拍手'],
  },
  {
    id: 'kitchen', name: '廚房・宵夜', sub: '會走動的人類在巡邏。桌上的跳蛛會撲向你，小心黏蠅紙和抽油煙機。',
    time: 180, target: 150, ambient: 'pc', difficulty: 3,
    hazards: ['走動的人類', '跳蛛', '黏蠅紙', '抽油煙機', '爐火', '踩踏'],
  },
  {
    id: 'camping', name: '夏夜露營', sub: '營火邊有兩個人類。蝙蝠靠聲音獵殺你，青蛙會一路跳過來。',
    time: 180, target: 160, ambient: 'night', difficulty: 4,
    hazards: ['蝙蝠', '青蛙', '營火濃煙', '兩個人類', '捕蚊燈'],
  },
  {
    id: 'boss1', name: '魔王：滅蚊達人 爸爸', sub: '爸爸拿著電蚊拍滿屋子追殺你。第三階段會放殺蟲煙霧彈。',
    time: 200, target: 170, ambient: 'pc', difficulty: 5, boss: true,
    hazards: ['追殺', '電蚊拍', '殺蟲劑', '踩踏', '煙霧上升', '頭燈'],
  },
  {
    id: 'garden', name: '黃昏花園', sub: '天還亮，人類看得很清楚。蜻蜓是蚊子的天敵，會成群追獵。',
    time: 180, target: 160, ambient: 'night', difficulty: 6,
    hazards: ['蜻蜓群', '園丁追殺', '青蛙', '跳蛛', '視野良好'],
  },
  {
    id: 'queen', name: '最終魔王：蜻蜓女王 媽媽', sub: '頂著媽媽的臉的巨大蜻蜓女王會一直鎖定你俯衝。吸飽吊床上人類的血！',
    time: 220, target: 180, ambient: 'night', difficulty: 7, boss: true,
    hazards: ['蜻蜓女王', '護衛蜻蜓', '狂暴化', '人類甦醒'],
  },
];

// Bonus missions: 3 per stage. kind → counter tracked in game.mission()
export const MISSION_TEXT = {
  parts: (n) => `叮咬 ${n} 個不同部位`,
  selfslap: (n) => `讓人類打到自己 ${n} 次`,
  dew: (n) => `收集 ${n} 顆隱藏露珠`,
  near: (n) => `驚險閃避 ${n} 次`,
  gulp: (n) => `一口氣吸 ${n} μL 不中斷`,
  greedy: (n) => `用「貪吸」吸到 ${n} μL`,
  nodeath: () => '零死亡吸滿目標',
};
export const MISSIONS = [
  [['parts', 3], ['gulp', 12], ['dew', 3]],
  [['selfslap', 1], ['near', 3], ['dew', 3]],
  [['parts', 4], ['greedy', 25], ['dew', 3]],
  [['selfslap', 2], ['gulp', 15], ['dew', 3]],
  [['parts', 4], ['near', 6], ['dew', 3]],
  [['selfslap', 2], ['nodeath', 1], ['dew', 3]],
  [['near', 8], ['greedy', 45], ['dew', 3]],
  [['nodeath', 1], ['gulp', 20], ['dew', 3]],
];
