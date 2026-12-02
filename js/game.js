/* ============================================================
   1000亿分之一 · 人类卡牌图鉴（致敬复刻版）
   单页游戏逻辑 · 无依赖 · 本地存档
   ============================================================ */
(function () {
  "use strict";

  const D = window.GAME_DATA;
  const KEY = "oneb_save_v1";
  const FREE_MS = 5 * 60 * 1000;
  const FREE_CAP = 12;
  const PACK_SIZE = 5;
  const PITY_AT = 10;

  const RARITY = {
    N:   { label: "平凡", color: "#8b9198", xp: 10 },
    R:   { label: "罕见", color: "#4f9d6b", xp: 30 },
    SR:  { label: "稀有", color: "#4c86d9", xp: 100 },
    SSR: { label: "史诗", color: "#a163e0", xp: 400 },
    UR:  { label: "传说", color: "#e3b23c", xp: 1200 }
  };
  const ORDER = ["N", "R", "SR", "SSR", "UR"];

  const PACKS = [
    { id: "all",     name: "全人类",     glyph: "众", sub: "从 1000 亿人中随机抽取",        unlock: 1,  procRate: 0.62 },
    { id: "cn",      name: "华夏",       glyph: "华", sub: "黄河与长江之间的人",            unlock: 1,  region: ["CN"], procRate: 0.55 },
    { id: "west",    name: "西方",       glyph: "西", sub: "欧罗巴与美洲",                  unlock: 1,  region: ["EU", "NA"], procRate: 0.55 },
    { id: "ancient", name: "古典时代",   glyph: "古", sub: "公元前 4000 年至公元 500 年",   unlock: 3,  ages: [-4000, 500], procRate: 0.5 },
    { id: "royal",   name: "帝王将相",   glyph: "王", sub: "执掌权柄之人",                  unlock: 5,  occ: ["君主", "将领", "政治家"], procRate: 0.4 },
    { id: "sci",     name: "科学之光",   glyph: "理", sub: "追问万物之理",                  unlock: 7,  occ: ["科学家", "发明家", "医学家", "工程师"], procRate: 0.45 },
    { id: "art",     name: "文艺星河",   glyph: "文", sub: "诗、画与乐",                    unlock: 9,  occ: ["文学", "诗人", "画家", "书法家", "雕塑家", "音乐家", "演员", "导演"], procRate: 0.4 },
    { id: "think",   name: "思想者",     glyph: "思", sub: "解释世界的人",                  unlock: 11, occ: ["思想家", "宗教", "教育家"], procRate: 0.4 },
    { id: "explore", name: "远方与商路", glyph: "行", sub: "走出去的人",                    unlock: 13, occ: ["探险家", "航海家", "商人", "企业家", "旅行家"], procRate: 0.4 },
    { id: "rare",    name: "稀世之珍",   glyph: "珍", sub: "保底 SR · 传说概率 ×12",        unlock: 15, procRate: 0, weights: { N: 0, R: 10, SR: 45, SSR: 33, UR: 12 } },
    { id: "future",  name: "未来人类",   glyph: "未", sub: "尚未出生的人",                  unlock: 18, procRate: 1, future: true }
  ];

  /* ---------------- 基础工具 ---------------- */
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  const randInt = function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); };
  const pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function xpNeed(level) { return Math.round(60 + 50 * Math.pow(level, 1.4)); }

  function levelInfo(xp) {
    let level = 1;
    let rem = xp;
    while (rem >= xpNeed(level) && level < 300) {
      rem -= xpNeed(level);
      level++;
    }
    return { level: level, into: rem, need: xpNeed(level) };
  }

  function luckOf(level) { return Math.min(40, (level - 1) * 1.5); }

  function rankOf(score) {
    return clamp(Math.round(1.1e11 * Math.exp(-score / 4)), 1, 1.1e11);
  }

  function fmtRank(n) {
    if (n < 10000) return n.toLocaleString("zh-CN");
    if (n < 1e8) return (n / 1e4).toFixed(n < 1e5 ? 1 : 0) + " 万";
    return (n / 1e8).toFixed(1) + " 亿";
  }

  function lifeText(card) {
    if (!card.birth) return "生卒不详";
    const b = card.birth < 0 ? "前" + (-card.birth) : String(card.birth);
    let d;
    if (!card.death) d = "？";
    else d = card.death < 0 ? "前" + (-card.death) : String(card.death);
    return b + " — " + d;
  }

  function regionName(code) { return D.REGION_NAMES[code] || code; }

  function scoreOf(card) {
    return Math.round((card.fame * 0.45 + card.merit * 0.2 + card.talent * 0.2 + card.legend * 0.15) * 10) / 10;
  }

  /* ---------------- 存档 ---------------- */
  let memorySave = null;
  let demoMode = false;

  function defaultState() {
    return {
      v: 3,
      xp: 0,
      level: 1,
      packs: 8,
      lastFree: Date.now(),
      pity: 0,
      draws: 0,
      opened: 0,
      collection: {},
      started: Date.now(),
      muted: false
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const s = JSON.parse(raw);
      if (!s || typeof s !== "object" || !s.collection) return defaultState();
      const base = defaultState();
      Object.keys(base).forEach(function (k) {
        if (s[k] === undefined) s[k] = base[k];
      });
      if (!s.level) s.level = levelInfo(s.xp || 0).level;
      return s;
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    if (demoMode) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      memorySave = state;
    }
  }

  /* ---------------- 声音 ---------------- */
  let ac = null;

  function tone(freq, dur, type, vol, delay) {
    if (state.muted) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const t0 = ac.currentTime + (delay || 0);
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.06, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    } catch (e) { /* 静默失败 */ }
  }

  function sfxRarity(r) {
    if (r === "UR") {
      tone(523, 0.22, "triangle", 0.07, 0);
      tone(659, 0.22, "triangle", 0.07, 0.09);
      tone(784, 0.4, "triangle", 0.08, 0.18);
    } else if (r === "SSR") {
      tone(440, 0.18, "triangle", 0.06, 0);
      tone(554, 0.3, "triangle", 0.06, 0.1);
    } else if (r === "SR") {
      tone(392, 0.22, "sine", 0.05, 0);
    } else if (r === "R") {
      tone(330, 0.15, "sine", 0.04, 0);
    } else {
      tone(262, 0.1, "sine", 0.03, 0);
    }
  }

  /* ---------------- 免费卡包 ---------------- */
  let freeJustAdded = 0;

  function accrueFree(now) {
    if (state.packs >= FREE_CAP) {
      state.lastFree = now;
      return 0;
    }
    const n = Math.floor((now - state.lastFree) / FREE_MS);
    if (n <= 0) return 0;
    const add = Math.min(n, FREE_CAP - state.packs);
    state.packs += add;
    if (n > add) state.lastFree = now;
    else state.lastFree += n * FREE_MS;
    return add;
  }

  function freeTimerText(now) {
    if (state.packs >= FREE_CAP) return "已囤满";
    const left = Math.max(0, FREE_MS - (now - state.lastFree));
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* ---------------- 抽卡 ---------------- */
  function weightsFor(pack, level) {
    const base = Object.assign({ N: 55, R: 28, SR: 12, SSR: 4, UR: 1 }, pack.weights || {});
    const luck = luckOf(level);
    const boost = { UR: 1 + luck / 100 * 4, SSR: 1 + luck / 100 * 2, SR: 1 + luck / 100, R: 1, N: 1 };
    const w = {};
    let sum = 0;
    ORDER.forEach(function (k) {
      w[k] = base[k] * boost[k];
      sum += w[k];
    });
    ORDER.forEach(function (k) { w[k] = (w[k] / sum) * 100; });
    return w;
  }

  function rollRarity(pack, level) {
    const w = weightsFor(pack, level);
    let r = Math.random() * 100;
    for (let i = 0; i < ORDER.length; i++) {
      r -= w[ORDER[i]];
      if (r <= 0) return ORDER[i];
    }
    return "N";
  }

  const poolCache = {};

  function packPool(pack) {
    if (poolCache[pack.id]) return poolCache[pack.id];
    const list = D.CURATED.filter(function (c) {
      if (pack.future) return false;
      if (pack.region && pack.region.indexOf(c.region) < 0) return false;
      if (pack.occ && pack.occ.indexOf(c.occ) < 0) return false;
      if (pack.ages) {
        if (!c.birth) return false;
        if (c.birth < pack.ages[0] || c.birth > pack.ages[1]) return false;
      }
      return true;
    });
    poolCache[pack.id] = list;
    return list;
  }

  function cloneCard(c) {
    return {
      id: c.id, name: c.name, birth: c.birth, death: c.death, region: c.region,
      occ: c.occ, fame: c.fame, merit: c.merit, talent: c.talent, legend: c.legend,
      epithet: c.epithet, score: c.score, rarity: c.rarity, proc: false
    };
  }

  function pickCurated(pool) {
    let total = 0;
    const weights = pool.map(function (c) {
      const w = state.collection[c.id] ? 1 : 3;
      total += w;
      return w;
    });
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return cloneCard(pool[i]);
    }
    return cloneCard(pool[pool.length - 1]);
  }

  function drawCard(pack, level) {
    const rarity = rollRarity(pack, level);

    if (pack.future) return makeProcedural(pack, rarity === "UR" ? "SR" : rarity);
    if (rarity === "SSR" || rarity === "UR") {
      let pool = packPool(pack).filter(function (c) { return c.rarity === rarity; });
      if (!pool.length) pool = packPool(pack).filter(function (c) { return c.rarity === "SSR" || c.rarity === "UR"; });
      if (!pool.length) return makeProcedural(pack, "SR");
      return pickCurated(pool);
    }

    let pool = packPool(pack).filter(function (c) { return c.rarity === rarity; });
    if (pool.length && Math.random() >= pack.procRate) return pickCurated(pool);
    if (!pool.length && Math.random() < pack.procRate) return makeProcedural(pack, rarity);
    if (pool.length) return pickCurated(pool);

    for (let i = ORDER.indexOf(rarity) - 1; i >= 0; i--) {
      const p = packPool(pack).filter(function (c) { return c.rarity === ORDER[i]; });
      if (p.length) return pickCurated(p);
    }
    return makeProcedural(pack, rarity);
  }

  /* ---------------- 程序生成普通人 ---------------- */
  const SURNAMES_CN = "李王张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤".split("");
  const GIVEN_CN = "子文德仁义礼智信伯仲叔季明光大正永安平康福寿喜顺全成功立建守继承世家国邦宗祖志学思道天云山川江河海松柏梅兰竹菊春秋冬雪雨风月星辰晨晓阳辉耀华英俊杰豪强刚勇毅宁静远清和雅贤良善慈慧敏灵秀芳香玉珠宝珍".split("");
  const GIVEN_CN2 = "子渊文远德昌仁义明光正大永兴国安平康福顺成建功立世守家承志学思道天云山河海松柏梅兰竹菊清和雅贤善慧敏灵秀".split("");

  const EU_GIVEN = ["约翰", "雅各布", "彼得", "保罗", "托马斯", "威廉", "亨利", "乔治", "爱德华", "理查", "罗伯特", "查理", "路易", "弗朗索瓦", "米歇尔", "皮埃尔", "安东尼", "马库斯", "卢修斯", "盖乌斯", "奥古斯特", "弗雷德里希", "卡尔", "海因里希", "汉斯", "约瑟夫", "尼古拉", "伊万", "德米特里", "安德烈", "帕维尔", "亚历克斯", "塞巴斯蒂安", "马蒂亚斯", "格雷戈里", "本尼迪克", "乌尔里希", "康拉德", "洛伦佐", "迭戈", "罗德里戈", "阿方索", "费尔南", "恩里克", "阿德里安", "维克多", "奥托", "雨果", "埃米尔", "菲利普"];
  const EU_FAMILY = ["史密斯", "约翰逊", "威廉姆斯", "布朗", "琼斯", "米勒", "戴维斯", "加西亚", "罗德里格斯", "马丁", "安德森", "泰勒", "托马斯", "埃尔南德斯", "摩尔", "马丁内斯", "杰克逊", "汤普森", "怀特", "洛佩兹", "冈萨雷斯", "哈里斯", "克拉克", "刘易斯", "罗宾逊", "沃克", "佩雷斯", "霍尔", "艾伦", "桑切斯", "赖特", "斯科特", "格林", "贝克", "亚当斯", "纳尔逊", "希尔", "拉米雷斯", "坎贝尔", "米切尔", "罗伯茨", "卡特", "菲利普斯", "埃文斯", "特纳", "托雷斯", "帕克", "柯林斯", "爱德华兹", "斯图尔特"];

  const ME_GIVEN = ["阿里", "哈桑", "侯赛因", "穆萨", "易卜拉欣", "优素福", "伊斯梅尔", "阿卜杜拉", "奥马尔", "哈立德", "萨利姆", "纳赛尔", "法鲁克", "塔里克", "亚辛", "马利克", "贾法尔", "卡里姆", "拉希德", "赛义德"];
  const ME_FATHER = ["伊本·阿里", "伊本·哈桑", "伊本·穆萨", "伊本·优素福", "伊本·奥马尔", "伊本·卡里姆", "伊本·赛义德"];
  const IN_GIVEN = ["拉姆", "克里希纳", "山卡尔", "拉尔", "钱德拉", "莫汉", "辛格", "库马尔", "沙尔玛", "维尔马", "古普塔", "拉奥", "奈尔", "梅农", "帕特尔", "乔希", "特里帕蒂", "米什拉", "亚达夫", "巴特"];
  const IN_FAMILY = ["辛格", "库马尔", "沙尔玛", "维尔马", "古普塔", "拉奥", "奈尔", "梅农", "帕特尔", "乔希", "特里帕蒂", "米什拉", "亚达夫", "巴特", "钱德拉"];
  const JP_SURNAME = ["佐藤", "铃木", "高桥", "田中", "伊藤", "渡边", "山本", "中村", "小林", "加藤", "吉田", "山田", "佐佐木", "山口", "松本", "井上", "木村", "清水", "山崎", "森田"];
  const JP_GIVEN = ["太郎", "次郎", "三郎", "平", "源", "助", "卫门", "吉", "作", "之助", "兵卫", "十兵卫", "千代", "鹤", "菊", "春", "秋", "雪", "藤", "松"];
  const AF_GIVEN = ["科菲", "夸梅", "阿马杜", "穆萨", "奥卢塞贡", "奇内杜", "塔比塔", "阿米娜", "法蒂玛", "卡里姆", "恩科西", "塔万达", "奇波", "阿布巴卡尔", "塞拉"];
  const AF_FAMILY = ["门萨", "奥凯福", "恩迪亚耶", "卡马拉", "迪奥普", "阿德巴约", "奥卢沃", "姆贝基", "恩科莫", "特拉奥雷"];
  const AM_GIVEN = ["迭戈", "胡安", "何塞", "卡洛斯", "米格尔", "安东尼奥", "弗朗西斯科", "曼努埃尔", "佩德罗", "路易斯", "巴勃罗", "安德烈斯"];
  const AM_FAMILY = ["加西亚", "罗德里格斯", "马丁内斯", "洛佩兹", "冈萨雷斯", "佩雷斯", "桑切斯", "拉米雷斯", "托雷斯", "弗洛雷斯", "里维拉", "莫拉莱斯"];
  const SEA_GIVEN = ["苏帕猜", "汶米", "阿南", "塔纳", "妮达", "颂猜", "巴育", "吉拉", "玛丽", "拉特纳"];
  const SEA_FAMILY = ["西里", "汶米", "蒲美", "沙瓦", "猜亚", "纳塔", "维拉", "颂巴", "差纳"];

  const COMMON_OCC = ["农夫", "陶匠", "铁匠", "织工", "渔夫", "牧人", "商人", "士兵", "水手", "僧侣", "书吏", "医师", "教师", "乐师", "画匠", "木匠", "石匠", "厨师", "猎人", "游侠", "小吏", "更夫", "盐工", "矿工", "牧羊人", "说书人", "抄经人", "草药师", "船工", "绣工"];
  const FUTURE_OCC = ["星际农夫", "轨道工程师", "数据拾荒者", "生态建筑师", "记忆修复师", "虚拟祭司", "合成厨师", "量子信使", "殖民地教师", "AI 伦理师", "深空领航员", "基因园丁"];
  const REGION_WEIGHTED = [["CN", 24], ["IN", 17], ["AF", 15], ["EU", 13], ["ME", 10], ["AM", 8], ["NA", 6], ["SEA", 4], ["JP", 3]];

  function weightedRegion() {
    let total = 0;
    REGION_WEIGHTED.forEach(function (r) { total += r[1]; });
    let x = Math.random() * total;
    for (let i = 0; i < REGION_WEIGHTED.length; i++) {
      x -= REGION_WEIGHTED[i][1];
      if (x <= 0) return REGION_WEIGHTED[i][0];
    }
    return "CN";
  }

  function nameFor(region) {
    if (region === "CN") {
      const sur = pick(SURNAMES_CN);
      const given = Math.random() < 0.55 ? pick(GIVEN_CN) : pick(GIVEN_CN) + pick(GIVEN_CN2);
      return sur + given;
    }
    if (region === "JP") return pick(JP_SURNAME) + pick(JP_GIVEN);
    if (region === "ME") return pick(ME_GIVEN) + "·" + pick(ME_FATHER);
    if (region === "IN") return pick(IN_GIVEN) + "·" + pick(IN_FAMILY);
    if (region === "AF") return pick(AF_GIVEN) + "·" + pick(AF_FAMILY);
    if (region === "AM") return pick(AM_GIVEN) + "·" + pick(AM_FAMILY);
    if (region === "SEA") return pick(SEA_GIVEN) + "·" + pick(SEA_FAMILY);
    if (region === "NA") return pick(EU_GIVEN) + "·" + pick(EU_FAMILY);
    return pick(EU_GIVEN) + "·" + pick(EU_FAMILY);
  }

  const PROC_BANDS = {
    N:   { fame: [2, 24],  merit: [4, 38],  talent: [4, 38],  legend: [4, 38] },
    R:   { fame: [46, 57], merit: [34, 58], talent: [34, 58], legend: [32, 56] },
    SR:  { fame: [66, 77], merit: [48, 74], talent: [48, 76], legend: [46, 74] }
  };

  const PROC_EPITHET = {
    N: ["史书不载的人", "某位无名的祖先", "被时间抹去的人", "一介凡人"],
    R: ["县志里的名字", "一乡之望", "略有薄名", "地方上的能人"],
    SR: ["被遗忘的能人", "未刻上碑的天才", "失传的匠人", "史册边缘的人"]
  };
  const FUTURE_EPITHET = ["尚未出生的人", "未来的陌生人", "还未到来的名字", "明日的无名者"];

  function randomBirth(pack) {
    if (pack.future) return 2026 + randInt(0, 160);
    if (pack.ages) return randInt(pack.ages[0], pack.ages[1]);
    const r = Math.random();
    if (r < 0.18) return randInt(-3000, -500);
    if (r < 0.36) return randInt(-500, 500);
    if (r < 0.55) return randInt(500, 1500);
    return randInt(1500, 2000);
  }

  function makeProcedural(pack, rarity) {
    const region = pack.region ? pick(pack.region) : weightedRegion();
    const occ = pack.future
      ? pick(FUTURE_OCC)
      : (pack.occ ? pick(pack.occ) : pick(COMMON_OCC));
    const band = PROC_BANDS[rarity] || PROC_BANDS.N;
    const fame = randInt(band.fame[0], band.fame[1]);
    const merit = randInt(band.merit[0], band.merit[1]);
    const talent = randInt(band.talent[0], band.talent[1]);
    const legend = randInt(band.legend[0], band.legend[1]);
    const birth = randomBirth(pack);
    let death = 0;
    if (pack.future && Math.random() < 0.5) death = 0;
    else if (birth > 0) death = birth + randInt(22, 82);
    const name = nameFor(region);
    const seed = name + "|" + birth + "|" + region + "|" + occ;
    return {
      id: "p" + hashStr(seed).toString(36),
      name: name,
      birth: birth,
      death: death,
      region: region,
      occ: occ,
      fame: fame,
      merit: merit,
      talent: talent,
      legend: legend,
      epithet: pack.future ? pick(FUTURE_EPITHET) : pick(PROC_EPITHET[rarity] || PROC_EPITHET.N),
      score: Math.round((fame * 0.45 + merit * 0.2 + talent * 0.2 + legend * 0.15) * 10) / 10,
      rarity: D.rarityOfScore(Math.round((fame * 0.45 + merit * 0.2 + talent * 0.2 + legend * 0.15) * 10) / 10),
      proc: true
    };
  }

  /* ---------------- 卡面渲染 ---------------- */
  function sigilSvg(seed) {
    let h = hashStr(seed);
    const pts = [];
    for (let i = 0; i < 7; i++) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      const a = (i / 7) * Math.PI * 2 + ((h % 97) / 97) * 0.32;
      const r = 14 + (h % 27);
      pts.push((50 + Math.cos(a) * r).toFixed(1) + "," + (50 + Math.sin(a) * r).toFixed(1));
    }
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const inner = 6 + (h % 12);
    let dots = "";
    for (let i = 0; i < 3; i++) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      const a = ((h % 360) / 180) * Math.PI;
      const r = 8 + (h % 24);
      dots += '<circle cx="' + (50 + Math.cos(a) * r).toFixed(1) + '" cy="' + (50 + Math.sin(a) * r).toFixed(1) + '" r="1.6" class="sig-dot"/>';
    }
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">'
      + '<circle cx="50" cy="50" r="40" class="sig-ring-outer"/>'
      + '<circle cx="50" cy="50" r="' + inner + '" class="sig-ring-inner"/>'
      + '<polygon points="' + pts.join(" ") + '" class="sig-poly"/>'
      + '<line x1="50" y1="4" x2="50" y2="96" class="sig-axis"/>'
      + '<line x1="4" y1="50" x2="96" y2="50" class="sig-axis"/>'
      + dots
      + "</svg>";
  }

  function statRows(card) {
    return [["名气", card.fame], ["功业", card.merit], ["才华", card.talent], ["传奇", card.legend]]
      .map(function (row) {
        return '<div class="stat-row"><span class="stat-label">' + row[0] + '</span>'
          + '<span class="stat-track"><i style="width:' + row[1] + '%"></i></span>'
          + '<b class="stat-val">' + row[1] + "</b></div>";
      })
      .join("");
  }

  function cardMarkup(card, extraClass) {
    const rank = rankOf(card.score);
    return '<div class="card r-' + card.rarity + " " + (extraClass || "") + '">'
      + '<div class="card-frame">'
      + '<span class="card-spine">人类档案 · NO.' + fmtRank(rank) + "</span>"
      + '<div class="card-top"><span class="rarity-tag">' + card.rarity + '</span>'
      + '<span class="rank-tag">史上前 ' + fmtRank(rank) + "</span></div>"
      + '<div class="card-sigil"><span class="card-watermark">' + esc(card.name.charAt(0)) + "</span>" + sigilSvg(card.name) + "</div>"
      + '<div class="card-name">' + esc(card.name) + "</div>"
      + '<div class="card-epithet">' + esc(card.epithet) + "</div>"
      + '<div class="card-meta">' + lifeText(card) + " · " + regionName(card.region) + " · " + esc(card.occ) + "</div>"
      + '<div class="card-stats">' + statRows(card) + "</div>"
      + '<div class="card-foot"><span>历史地位</span><b>' + card.score + "</b></div>"
      + "</div></div>";
  }

  function verdict(card) {
    if (card.proc) {
      if (card.rarity === "N") return "史书没有记下这个名字。但这个人确实活过，呼吸过，爱过。";
      if (card.rarity === "R") return "地方志里留下了半个名字，剩下的一半交给了传说。";
      return "史册将他遗漏，数据却不肯：这是一个本可以留下名字的人。";
    }
    const r = rankOf(card.score);
    if (r <= 10) return "人类历史的最前排。几乎每一个活着的人都听说过这个名字。";
    if (r <= 1000) return "站在千万人之上。教科书会为这个名字留出一行。";
    if (r <= 100000) return "在自己的时代，这个名字曾经很响。";
    return "一个被记住的名字——在 1000 亿人里，这已经很难。";
  }

  function miniMarkup(entry) {
    const c = entry.card;
    return '<button class="mini r-' + c.rarity + '" data-id="' + c.id + '">'
      + '<span class="mini-top"><span class="mini-rar">' + c.rarity + "</span>"
      + (entry.count > 1 ? '<span class="mini-count">×' + entry.count + "</span>" : "") + "</span>"
      + '<span class="mini-sigil">' + sigilSvg(c.name) + "</span>"
      + '<span class="mini-name">' + esc(c.name) + "</span>"
      + '<span class="mini-epi">' + esc(c.epithet) + "</span>"
      + '<span class="mini-rank">史上前 ' + fmtRank(rankOf(c.score)) + "</span>"
      + "</button>";
  }

  /* ---------------- 顶部 HUD ---------------- */
  function renderHud() {
    const info = levelInfo(state.xp);
    const pct = Math.round((info.into / info.need) * 100);
    $("#hud").innerHTML = ""
      + '<div class="hud-level"><span class="hud-k">等级</span><b>LV ' + info.level + "</b></div>"
      + '<div class="hud-xp"><div class="xp-bar"><i style="width:' + pct + '%"></i></div>'
      + '<span class="xp-text">' + info.into + " / " + info.need + "</span></div>"
      + '<div class="hud-chip"><span class="hud-k">卡包</span><b>' + state.packs + "</b></div>"
      + '<div class="hud-chip luck"><span class="hud-k">幸运</span><b>+' + luckOf(info.level).toFixed(1) + "%</b></div>"
      + '<button class="sound-btn" id="soundBtn" title="声音">' + (state.muted ? "🔇" : "🔊") + "</button>";
  }

  function renderHome() {
    const info = levelInfo(state.xp);
    const ids = Object.keys(state.collection);
    let best = null;
    ids.forEach(function (id) {
      const c = state.collection[id].card;
      if (!best || c.score > best.score) best = c;
    });

    let bestHtml;
    if (best) {
      bestHtml = '<div class="hero-card-wrap">' + cardMarkup(best, "card-hero") + "</div>";
    } else {
      bestHtml = '<div class="hero-empty"><span class="empty-seal">亿</span><p>还没有抽到任何人<br>撕开第一包，看看是谁</p></div>';
    }

    const packHtml = PACKS.map(function (p) {
      const locked = info.level < p.unlock;
      return '<button class="pack' + (locked ? " locked" : "") + '" data-pack="' + p.id + '" data-glyph="' + p.glyph + '"' + (locked ? " disabled" : "") + ">"
        + '<span class="pack-glyph">' + p.glyph + "</span>"
        + '<span class="pack-name">' + p.name + "</span>"
        + '<span class="pack-sub">' + (locked ? "LV " + p.unlock + " 解锁" : p.sub) + "</span>"
        + '<span class="pack-cost">1 卡包</span>'
        + "</button>";
    }).join("");

    $("#view-gacha").innerHTML = ""
      + '<div class="hero">'
      + '<div class="hero-copy">'
      + '<p class="kicker">人类史上，约有 1000 亿人曾经活过</p>'
      + '<h2>在 1000 亿分之一里<br>抽到你的那一个</h2>'
      + '<p class="lede">每一张卡，都是一个真实存在过的人。名气、功业、才华、传奇，四个维度决定 TA 在人类史上的位置。</p>'
      + '<div class="hero-stats">'
      + '<div><b>' + ids.length + "</b><span>已收集</span></div>"
      + '<div><b>' + state.opened + "</b><span>已开包</span></div>"
      + '<div><b>' + (best ? fmtRank(rankOf(best.score)) : "—") + "</b><span>最高排名</span></div>"
      + "</div>"
      + "</div>"
      + '<div class="hero-side">' + bestHtml + '<p class="hero-side-cap">' + (best ? "馆藏之最 · " + esc(best.name) : "馆藏待填") + "</p></div>"
      + "</div>"
      + '<div class="free-bar">'
      + '<div class="free-left"><span class="free-icon">◇</span><div><b>免费卡包</b><span>每 5 分钟 +1，最多囤 ' + FREE_CAP + " 个</span></div></div>"
      + '<div class="free-right"><b id="freeTimer">' + freeTimerText(Date.now()) + "</b><span>持有 " + state.packs + " 个</span></div>"
      + "</div>"
      + '<section class="pack-section"><div class="section-head"><h3>选择卡包</h3>'
      + '<span class="section-note">升级提升高罕概率、解锁新卡池</span></div>'
      + '<div class="pack-grid">' + packHtml + "</div></section>";
  }

  /* ---------------- 图鉴 ---------------- */
  const dex = { rarity: "all", q: "", sort: "rarity" };

  function dexEntries() {
    const list = Object.keys(state.collection).map(function (id) { return state.collection[id]; });
    const q = dex.q.trim().toLowerCase();
    const filtered = list.filter(function (e) {
      if (dex.rarity !== "all" && e.card.rarity !== dex.rarity) return false;
      if (!q) return true;
      return (e.card.name + e.card.epithet + e.card.occ + regionName(e.card.region)).toLowerCase().indexOf(q) >= 0;
    });
    filtered.sort(function (a, b) {
      if (dex.sort === "rank") return b.card.score - a.card.score;
      if (dex.sort === "name") return a.card.name.localeCompare(b.card.name, "zh");
      if (dex.sort === "recent") return b.first - a.first;
      const d = ORDER.indexOf(b.card.rarity) - ORDER.indexOf(a.card.rarity);
      if (d !== 0) return d;
      return b.card.score - a.card.score;
    });
    return filtered;
  }

  function renderDexGrid() {
    const grid = $("#dexGrid");
    if (!grid) return;
    const list = dexEntries();
    $("#dexCount").textContent = list.length + " / " + Object.keys(state.collection).length + " 张";
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state">没有符合条件的卡牌。<br>去抽几包，或者换个筛选条件。</div>';
      return;
    }
    grid.innerHTML = list.map(miniMarkup).join("");
  }

  function renderDex() {
    const total = Object.keys(state.collection).length;
    const rar = ["all"].concat(ORDER.slice().reverse());
    const chips = rar.map(function (r) {
      const on = dex.rarity === r ? " on" : "";
      return '<button class="chip' + on + '" data-rarity="' + r + '">' + (r === "all" ? "全部" : r) + "</button>";
    }).join("");
    $("#view-dex").innerHTML = ""
      + '<div class="dex-head"><div><h3>人类图鉴</h3>'
      + '<p class="section-note">已收集 <b>' + total + "</b> 人 · 名人库共 " + D.CURATED.length + " 人</p></div>"
      + '<div class="dex-search"><input id="dexSearch" type="search" placeholder="搜索姓名、称号、职业、地域" value="' + esc(dex.q) + '"></div></div>'
      + '<div class="dex-toolbar"><div class="chips">' + chips + "</div>"
      + '<select id="dexSort"><option value="rarity">按稀有度</option><option value="rank">按历史地位</option><option value="recent">按获得时间</option><option value="name">按姓名</option></select>'
      + '<span class="dex-count" id="dexCount"></span></div>'
      + '<div class="mini-grid" id="dexGrid"></div>';

    const sortSel = $("#dexSort");
    sortSel.value = dex.sort;
    sortSel.addEventListener("change", function () {
      dex.sort = this.value;
      renderDexGrid();
    });
    $("#dexSearch").addEventListener("input", function () {
      dex.q = this.value;
      renderDexGrid();
    });
    renderDexGrid();
  }

  /* ---------------- 数据页 ---------------- */
  function renderStats() {
    const ids = Object.keys(state.collection);
    const counts = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
    let best = null;
    ids.forEach(function (id) {
      const c = state.collection[id].card;
      counts[c.rarity] = (counts[c.rarity] || 0) + 1;
      if (!best || c.score > best.score) best = c;
    });
    const info = levelInfo(state.xp);
    const start = new Date(state.started);
    const startText = start.getFullYear() + "." + (start.getMonth() + 1) + "." + start.getDate();

    const rarityBars = ORDER.slice().reverse().map(function (r) {
      const c = counts[r] || 0;
      const pct = ids.length ? Math.round((c / ids.length) * 100) : 0;
      return '<div class="rarity-bar"><span class="rb-tag r-' + r + '">' + r + "</span>"
        + '<span class="rb-track"><i class="r-' + r + '" style="width:' + pct + '%"></i></span>'
        + '<b>' + c + "</b></div>";
    }).join("");

    $("#view-stats").innerHTML = ""
      + '<div class="stats-head"><h3>记录</h3><p class="section-note">从 ' + startText + " 开始的旅程</p></div>"
      + '<div class="stat-cards">'
      + '<div class="stat-card"><span>开包</span><b>' + state.opened + '</b></div>'
      + '<div class="stat-card"><span>翻过的卡</span><b>' + state.draws + '</b></div>'
      + '<div class="stat-card"><span>收集</span><b>' + ids.length + '</b></div>'
      + '<div class="stat-card"><span>等级</span><b>LV ' + info.level + "</b></div>"
      + "</div>"
      + '<div class="panel"><div class="panel-head"><h4>稀有度分布</h4>'
      + '<span class="panel-note">幸运 +' + luckOf(info.level).toFixed(1) + "% · 保底计数 " + state.pity + "/" + PITY_AT + "</span></div>"
      + rarityBars + "</div>"
      + '<div class="panel"><div class="panel-head"><h4>馆藏之最</h4></div>'
      + (best ? '<div class="best-row">' + cardMarkup(best, "card-best") + "<div class=\"best-info\"><b>" + esc(best.name) + "</b><p>" + esc(best.epithet) + "</p><p class=\"best-sub\">" + lifeText(best) + " · " + regionName(best.region) + " · " + esc(best.occ) + "</p><p class=\"best-sub\">历史地位 <b class=\"best-score\">" + best.score + "</b> · 史上前 " + fmtRank(rankOf(best.score)) + " 位</p><p class=\"best-verdict\">" + verdict(best) + "</p></div></div>" : '<p class="panel-note">还没有卡牌。</p>')
      + "</div>"
      + '<div class="panel"><div class="panel-head"><h4>存档</h4></div>'
      + '<div class="save-row">'
      + '<button class="btn" id="exportBtn">导出存档</button>'
      + '<button class="btn" id="importBtn">导入存档</button>'
      + '<button class="btn danger" id="resetBtn">重置进度</button>'
      + '<input type="file" id="importFile" accept="application/json,.json" hidden>'
      + "</div>"
      + '<p class="panel-note">导出后可以把进度迁移到其它浏览器；导入会覆盖当前存档。</p>'
      + "</div>"
      + '<div class="panel about"><div class="panel-head"><h4>关于</h4></div>'
      + "<p>本作是《1000亿分之一》的独立致敬复刻版：玩法灵感来自原作，代码、卡面与数据均为自建，与原作者及 100bcards.com 无关。</p>"
      + "<p>名人卡依据公开史料整理，属性与排名是游戏化演绎，不是学术评价；程序生成的普通古人为虚构人物，但「他们都曾活过」这件事是真的。</p>"
      + "</div>";

    $("#exportBtn").addEventListener("click", exportSave);
    $("#importBtn").addEventListener("click", function () { $("#importFile").click(); });
    $("#importFile").addEventListener("change", importSave);
    $("#resetBtn").addEventListener("click", resetSave);
  }

  function exportSave() {
    const data = JSON.stringify(state, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = "100b-save-" + d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2) + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
    toast("存档已导出");
  }

  function importSave(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const obj = JSON.parse(reader.result);
        if (!obj || typeof obj !== "object" || !obj.collection) throw new Error("bad");
        if (!confirm("导入将覆盖当前存档，确定继续？")) return;
        const base = defaultState();
        Object.keys(base).forEach(function (k) {
          if (obj[k] === undefined) obj[k] = base[k];
        });
        obj.level = levelInfo(obj.xp || 0).level;
        state = obj;
        save();
        toast("存档已导入");
        renderAll();
      } catch (err) {
        toast("存档格式不正确");
      }
    };
    reader.readAsText(file);
  }

  function resetSave() {
    if (!confirm("确定要清空所有进度吗？此操作不可撤销。")) return;
    state = defaultState();
    save();
    renderAll();
    toast("进度已重置");
  }

  /* ---------------- 抽卡流程 ---------------- */
  let currentOpen = null;

  function startPack(packId) {
    const pack = PACKS.filter(function (p) { return p.id === packId; })[0];
    if (!pack) return;
    const info = levelInfo(state.xp);
    if (info.level < pack.unlock) {
      toast("等级不足，LV " + pack.unlock + " 解锁");
      return;
    }
    if (state.packs < 1) {
      toast("没有卡包了，等一等免费卡包");
      return;
    }

    state.packs--;
    state.opened++;

    const cards = [];
    for (let i = 0; i < PACK_SIZE; i++) cards.push(drawCard(pack, info.level));

    const hasHigh = cards.some(function (c) { return c.rarity === "SSR" || c.rarity === "UR"; });
    if (!hasHigh && state.pity >= PITY_AT - 1 && !pack.future) {
      let highPool = packPool(pack).filter(function (c) { return c.rarity === "SSR" || c.rarity === "UR"; });
      if (!highPool.length) highPool = D.CURATED.filter(function (c) { return c.rarity === "SSR" || c.rarity === "UR"; });
      if (highPool.length) cards[PACK_SIZE - 1] = pickCurated(highPool);
    }
    const nowHigh = cards.some(function (c) { return c.rarity === "SSR" || c.rarity === "UR"; });
    state.pity = nowHigh ? 0 : state.pity + 1;

    let gained = 0;
    let newCount = 0;
    let dupCount = 0;
    const results = cards.map(function (card) {
      const rec = state.collection[card.id];
      let isNew = false;
      if (rec) {
        rec.count++;
        dupCount++;
      } else {
        state.collection[card.id] = { card: card, count: 1, first: Date.now() };
        isNew = true;
        newCount++;
      }
      const xp = Math.round(RARITY[card.rarity].xp * (isNew ? 1 : 0.5));
      gained += xp;
      return { card: card, isNew: isNew, xp: xp };
    });
    gained += 20;
    state.xp += gained;
    state.draws += PACK_SIZE;

    const beforeLevel = state.level || 1;
    const afterInfo = levelInfo(state.xp);
    let leveledTo = 0;
    if (afterInfo.level > beforeLevel) {
      state.packs += 2 * (afterInfo.level - beforeLevel);
      leveledTo = afterInfo.level;
      state.level = afterInfo.level;
    }

    save();
    renderHud();
    renderHome();
    if (document.getElementById("view-dex").classList.contains("active")) renderDex();

    currentOpen = { pack: pack, results: results, gained: gained, newCount: newCount, dupCount: dupCount, leveledTo: leveledTo, revealed: 0 };
    showPackStage();
    if (leveledTo) toast("升级！LV " + leveledTo + " · 获得 " + (2 * (leveledTo - beforeLevel)) + " 个卡包");
  }

  function overlayEl() { return $("#overlay"); }

  function syncScrollLock() {
    const locked =
      !$("#overlay").classList.contains("hidden") ||
      !$("#modal").classList.contains("hidden");
    document.body.classList.toggle("no-scroll", locked);
  }

  function showPackStage() {
    const pack = currentOpen.pack;
    const o = overlayEl();
    o.innerHTML = ""
      + '<div class="open-shell">'
      + '<button class="close-btn" data-close="1" aria-label="关闭">×</button>'
      + '<p class="open-kicker">你打开了</p>'
      + '<h3 class="open-title">' + pack.name + "卡包</h3>"
      + '<div class="pack-stage">'
      + '<div class="big-pack"><span class="big-pack-glyph">' + pack.glyph + "</span>"
      + '<span class="big-pack-name">' + pack.name + "</span>"
      + '<span class="big-pack-sub">' + pack.sub + "</span></div>"
      + '<button class="btn primary rip-btn" data-rip="1">撕开卡包</button>'
      + '<p class="open-hint">里面是 5 个人</p>'
      + "</div></div>";
    o.classList.remove("hidden");
    syncScrollLock();
  }

  function showReveal() {
    const o = overlayEl();
    const pack = currentOpen.pack;
    const results = currentOpen.results;
    o.innerHTML = ""
      + '<div class="open-shell wide">'
      + '<button class="close-btn" data-close="1" aria-label="关闭">×</button>'
      + '<div class="reveal-top"><p class="open-kicker">' + pack.name + "卡包</p>"
      + '<h3 class="open-title">五个人，正在醒来</h3></div>'
      + '<div class="reveal-grid">'
      + results.map(function (r, i) {
        return '<div class="flip" data-i="' + i + '">'
          + '<div class="flip-inner">'
          + '<div class="flip-face flip-back"><span class="back-sigil">亿</span><span class="back-no">' + (i + 1) + " / 5</span></div>"
          + '<div class="flip-face flip-front">' + cardMarkup(r.card, "card-reveal")
          + (r.isNew ? '<span class="new-flag">NEW</span>' : '<span class="dup-flag">重复 +' + r.xp + " XP</span>")
          + "</div></div></div>";
      }).join("")
      + "</div>"
      + '<div class="reveal-foot">'
      + '<div class="reveal-progress" id="revealProgress">点击卡牌翻开 · 0 / 5</div>'
      + '<div class="reveal-actions">'
      + '<button class="btn ghost" data-openall="1" id="openAllBtn">全部翻开</button>'
      + '<div class="summary hidden" id="openSummary">'
      + '<span>收获 <b>+' + currentOpen.gained + " XP</b></span>"
      + '<span>新卡 <b>' + currentOpen.newCount + "</b> · 重复 <b>" + currentOpen.dupCount + "</b></span>"
      + "</div>"
      + '<button class="btn primary hidden" data-again="1" id="againBtn">再开一包</button>'
      + '<button class="btn hidden" data-close="1" id="doneBtn">收下</button>'
      + "</div></div></div>";
    o.classList.remove("hidden");
    syncScrollLock();
    currentOpen.revealed = 0;
  }

  function revealCard(i) {
    if (!currentOpen) return;
    const el = $('.flip[data-i="' + i + '"]');
    if (!el || el.classList.contains("on")) return;
    el.classList.add("on");
    const card = currentOpen.results[i].card;
    sfxRarity(card.rarity);
    if (card.rarity === "SSR" || card.rarity === "UR") sparks(el);
    currentOpen.revealed++;
    const prog = $("#revealProgress");
    if (prog) prog.textContent = "点击卡牌翻开 · " + currentOpen.revealed + " / " + PACK_SIZE;
    if (currentOpen.revealed >= PACK_SIZE) finishReveal();
  }

  function finishReveal() {
    const summary = $("#openSummary");
    if (summary) summary.classList.remove("hidden");
    const again = $("#againBtn");
    if (again) {
      again.classList.remove("hidden");
      if (currentOpen && currentOpen.pack) again.textContent = "再开一包 · " + currentOpen.pack.name;
    }
    const done = $("#doneBtn");
    if (done) done.classList.remove("hidden");
    const all = $("#openAllBtn");
    if (all) all.classList.add("hidden");
    const prog = $("#revealProgress");
    if (prog) prog.textContent = "全部翻开";
  }

  function revealAll() {
    if (!currentOpen) return;
    currentOpen.results.forEach(function (r, i) {
      setTimeout(function () { revealCard(i); }, i * 110);
    });
  }

  function sparks(el) {
    const rect = el.getBoundingClientRect();
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("span");
      s.className = "spark";
      const ang = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 100;
      s.style.setProperty("--dx", Math.cos(ang) * dist + "px");
      s.style.setProperty("--dy", Math.sin(ang) * dist + "px");
      s.style.left = (rect.width / 2) + "px";
      s.style.top = (rect.height / 2) + "px";
      el.appendChild(s);
      setTimeout(function () { s.remove(); }, 900);
    }
  }

  function closeOverlay() {
    const o = overlayEl();
    o.classList.add("hidden");
    o.innerHTML = "";
    currentOpen = null;
    syncScrollLock();
  }

  /* ---------------- 卡牌详情 ---------------- */
  function openCard(id) {
    const rec = state.collection[id];
    if (!rec) return;
    const c = rec.card;
    const m = $("#modal");
    m.innerHTML = ""
      + '<div class="modal-shell">'
      + '<button class="close-btn" data-mclose="1" aria-label="关闭">×</button>'
      + '<div class="modal-card">' + cardMarkup(c) + "</div>"
      + '<div class="modal-info">'
      + '<span class="modal-rarity r-' + c.rarity + '">' + c.rarity + " · " + RARITY[c.rarity].label + "</span>"
      + '<h3>' + esc(c.name) + "</h3>"
      + '<p class="modal-epi">' + esc(c.epithet) + "</p>"
      + '<dl class="modal-meta">'
      + "<div><dt>生卒</dt><dd>" + lifeText(c) + "</dd></div>"
      + "<div><dt>地域</dt><dd>" + regionName(c.region) + "</dd></div>"
      + "<div><dt>职业</dt><dd>" + esc(c.occ) + "</dd></div>"
      + "<div><dt>历史地位</dt><dd>" + c.score + " · 第 " + fmtRank(rankOf(c.score)) + " 位</dd></div>"
      + "<div><dt>获得</dt><dd>共 " + rec.count + " 张</dd></div>"
      + "</dl>"
      + '<p class="modal-verdict">' + verdict(c) + "</p>"
      + "</div></div>";
    m.classList.remove("hidden");
    syncScrollLock();
  }

  function closeModal() {
    const m = $("#modal");
    m.classList.add("hidden");
    m.innerHTML = "";
    syncScrollLock();
  }

  /* ---------------- 提示 ---------------- */
  let toastTimer = null;

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  /* ---------------- 视图 ---------------- */
  let currentView = "gacha";

  function switchView(view) {
    currentView = view;
    $$(".tabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.view === view);
    });
    $("#view-gacha").classList.toggle("active", view === "gacha");
    $("#view-dex").classList.toggle("active", view === "dex");
    $("#view-stats").classList.toggle("active", view === "stats");
    if (view === "dex") renderDex();
    if (view === "stats") renderStats();
  }

  function renderAll() {
    renderHud();
    renderHome();
    if (currentView === "dex") renderDex();
    if (currentView === "stats") renderStats();
  }

  /* ---------------- 计时 ---------------- */
  let lastSaveTick = 0;

  function tick() {
    const now = Date.now();
    const added = accrueFree(now);
    if (added) {
      renderHud();
      if (currentView === "gacha") {
        const ft = $("#freeTimer");
        if (ft) ft.textContent = freeTimerText(now);
        const hold = $(".free-right span");
        if (hold) hold.textContent = "持有 " + state.packs + " 个";
      }
      save();
    }
    const ft = $("#freeTimer");
    if (ft) ft.textContent = freeTimerText(now);
    if (now - lastSaveTick > 20000) {
      lastSaveTick = now;
      save();
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    $$(".tabs button").forEach(function (b) {
      b.addEventListener("click", function () { switchView(this.dataset.view); });
    });

    document.addEventListener("click", function (e) {
      const t = e.target;
      const packBtn = t.closest("[data-pack]");
      if (packBtn) {
        startPack(packBtn.dataset.pack);
        return;
      }
      const mini = t.closest(".mini");
      if (mini) {
        openCard(mini.dataset.id);
        return;
      }
      const chip = t.closest("[data-rarity]");
      if (chip) {
        dex.rarity = chip.dataset.rarity;
        $$(".chip").forEach(function (c) { c.classList.toggle("on", c.dataset.rarity === dex.rarity); });
        renderDexGrid();
        return;
      }
      if (t.closest("[data-rip]")) {
        sfxRarity("R");
        showReveal();
        return;
      }
      const flip = t.closest(".flip");
      if (flip && !flip.classList.contains("on")) {
        revealCard(parseInt(flip.dataset.i, 10));
        return;
      }
      if (t.closest("[data-openall]")) {
        revealAll();
        return;
      }
      if (t.closest("[data-again]")) {
        const packId = currentOpen ? currentOpen.pack.id : null;
        closeOverlay();
        if (packId) startPack(packId);
        return;
      }
      if (t.closest("[data-close]")) {
        closeOverlay();
        return;
      }
      if (t.closest("[data-mclose]") || t.id === "modal") {
        closeModal();
        return;
      }
      if (t.id === "soundBtn") {
        state.muted = !state.muted;
        save();
        renderHud();
        if (!state.muted) tone(440, 0.1, "sine", 0.04);
        return;
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!$("#modal").classList.contains("hidden")) closeModal();
        else if (!$("#overlay").classList.contains("hidden")) closeOverlay();
      }
      if (e.key === " " && !$("#overlay").classList.contains("hidden") && currentOpen) {
        e.preventDefault();
        revealAll();
      }
    });
  }

  /* ---------------- 演示模式（用于截图/预览） ---------------- */
  function demo() {
    document.documentElement.classList.add("no-anim");
    const names = ["孔子", "牛顿", "李白", "李清照", "张謇"];
    const picks = names.map(function (n) {
      const c = D.CURATED.filter(function (x) { return x.name === n; })[0];
      return c ? cloneCard(c) : D.CURATED[0];
    });
    currentOpen = {
      pack: PACKS[0],
      results: picks.map(function (c) { return { card: c, isNew: true, xp: 0 }; }),
      gained: 0, newCount: 5, dupCount: 0, leveledTo: 0, revealed: 0
    };
    showReveal();
    setTimeout(revealAll, 350);
  }

  /* ---------------- 演示数据 ---------------- */
  function seedDemo(kind) {
    demoMode = true;
    const names = ["孔子", "牛顿", "爱因斯坦", "李白", "李清照", "张謇", "梵高", "诸葛亮", "鲁迅", "王羲之", "朱元璋", "居里夫人", "贝多芬", "司马迁", "郑和", "杜甫", "苏轼", "曹操", "武则天", "特斯拉", "海明威", "宫崎骏", "梅西", "乔布斯", "陶渊明", "玄奘", "张衡", "扁鹊", "李时珍", "袁隆平"];
    names.forEach(function (n, i) {
      const c = D.CURATED.filter(function (x) { return x.name === n; })[0];
      if (!c) return;
      state.collection[c.id] = {
        card: cloneCard(c),
        count: i % 5 === 0 ? 2 : 1,
        first: Date.now() - i * 60000
      };
    });
    state.xp = 5200;
    state.level = levelInfo(state.xp).level;
    state.packs = 9;
    state.opened = 37;
    state.draws = 185;
    state.pity = 4;
    renderAll();
    if (kind === "dex") switchView("dex");
    if (kind === "stats") switchView("stats");
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    accrueFree(Date.now());
    state.level = levelInfo(state.xp).level;
    renderHud();
    renderHome();
    bindEvents();
    setInterval(tick, 1000);
    save();
    setTimeout(function () {
      const app = document.getElementById("app");
      if (app) app.classList.remove("boot");
    }, 1800);
    if (location.hash === "#demo") demo();
    else if (location.hash.indexOf("#demo-") === 0) seedDemo(location.hash.slice(6));
  }

  init();
})();
