// 餐點健康快評：前端與 /api/dietitan 共用的型別、模型清單與固定說明文字。
// 這個檔案不能放任何伺服器專用的東西（會被前端打包）。

/**
 * 可選的 OpenAI 模型（價格：每 100 萬 tokens 的美元，取自 OpenAI 官方定價頁，2026-11）
 * reasoning：是否為推理模型。推理模型要帶 reasoning.effort="none" 才不會多花推理 tokens；
 * gpt-4o-mini、gpt-4.1-mini 不是推理模型，帶了這個參數反而會被 OpenAI 拒絕。
 * vision：是否開放上傳照片。gpt-4o-mini 的圖片計價很貴（一張照片約 2.5 萬 tokens），所以不開放。
 */
export const DIETITIAN_MODELS = [
  { id: "gpt-6-luna", label: "gpt-6-luna", note: "推薦・最省", input: 0.1, output: 0.5, reasoning: true, vision: true },
  { id: "gpt-4o-mini", label: "gpt-4o-mini", note: "便宜・簡單", input: 0.15, output: 0.6, reasoning: false, vision: false },
  { id: "gpt-4.1-mini", label: "gpt-4.1-mini", note: "便宜・簡單", input: 0.4, output: 1.6, reasoning: false, vision: true },
  { id: "gpt-5.6-luna", label: "gpt-5.6-luna", note: "", input: 0.2, output: 1.2, reasoning: true, vision: true },
  { id: "gpt-6.1-terra", label: "gpt-6.1-terra", note: "較聰明・較貴", input: 1.0, output: 5.0, reasoning: true, vision: true },
] as const;

export type DietitianModelId = (typeof DIETITIAN_MODELS)[number]["id"];
export const DEFAULT_DIETITIAN_MODEL: DietitianModelId = "gpt-6-luna";

export function isDietitianModel(id: unknown): id is DietitianModelId {
  return DIETITIAN_MODELS.some((m) => m.id === id);
}

export function dietitianModel(id: DietitianModelId) {
  return DIETITIAN_MODELS.find((m) => m.id === id) ?? DIETITIAN_MODELS[0];
}

/** 一般一次分析約 1,500 輸入、500 輸出 tokens 的估計費用（美元） */
export function typicalCostUsd(id: DietitianModelId) {
  return estimateCostUsd(id, 1500, 500);
}

/** 依實際用量估算這次花費（美元） */
export function estimateCostUsd(model: DietitianModelId, inputTokens: number, outputTokens: number) {
  const m = DIETITIAN_MODELS.find((x) => x.id === model) ?? DIETITIAN_MODELS[0];
  return (inputTokens * m.input + outputTokens * m.output) / 1_000_000;
}

export const MEAL_TYPES = ["早餐", "午餐", "晚餐", "點心・宵夜", "一整天"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_MAX_CHARS = 500;

/** 小主廚追問：最多幾題（一次問完，回答後只再呼叫一次 API） */
export const MAX_QUESTIONS = 2;

/** 餐點照片（非必填）：瀏覽器先縮到長邊 1024px 的 JPEG，再以 data URL 傳給 API */
export const IMAGE_MAX_SIDE = 1024;
export const IMAGE_MAX_DATA_URL_CHARS = 2_000_000; // 約 1.5MB
export const RECOGNIZED_MAX_CHARS = 200;
export const ANSWER_MAX_CHARS = 80;

/**
 * 依餐別判斷哪些類別「這一餐不需要」（點心、宵夜不要求整套餐盤）。乳品、水果另外處理（一律是加分項）。
 * 前後端共用：提示模型、也在伺服器端再保險修正一次。
 */
export function notNeededGroups(mealType: MealType): FoodGroup[] {
  if (mealType === "點心・宵夜") return ["全穀雜糧類", "豆魚蛋肉類", "蔬菜類"];
  return [];
}

/** 國健署六大類食物 */
export const FOOD_GROUPS = ["全穀雜糧類", "豆魚蛋肉類", "乳品類", "蔬菜類", "水果類", "油脂與堅果種子類"] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

/**
 * 「不需要」：這一餐本來就不必出現（例如點心不要求蔬菜），不列入扣分
 * 「加分」：只用在乳品類、水果類。這兩類是加分項：有吃就加分，沒有吃不評價、不扣分（顯示「有會更棒！」）
 */
export const GROUP_LEVELS = ["足夠", "偏少", "沒有", "偏多", "不需要", "加分"] as const;

/** 判斷描述裡有沒有真的提到乳製品（奶茶多半是奶精，不算；鮮奶茶算） */
export function mentionsDairy(text: string) {
  return /牛奶|鮮奶|鮮乳|奶粉|保久乳|優格|優酪|起司|乳酪|拿鐵|乳品|乳製品|milk|latte|yogurt|cheese/i.test(text);
}

/** 加分項：乳品、水果（有吃才加分，沒吃不評價） */
export const BONUS_GROUPS = ["乳品類", "水果類"] as const;

/** 判斷描述裡有沒有真的提到水果（「堅果」「果凍」「果醬」「○○口味」不算）；模型也要判定有吃才算加分 */
export function mentionsFruit(text: string) {
  // 「草莓果醬」「芒果口味」「蘋果風味」這類只是口味，連同前面的水果名一起去掉
  const t = text
    .replace(/[\u4e00-\u9fff]{0,3}(果醬|果凍|口味|風味|香精)/g, "")
    .replace(/堅果|果糖|腰果|開心果|夏威夷果|果汁機|果仁/g, "");
  return /水果|果汁|香蕉|蘋果|芭樂|番石榴|橘子|橘|柳丁|柳橙|橙|奇異果|葡萄|西瓜|木瓜|鳳梨|芒果|草莓|藍莓|蔓越莓|梨|水蜜桃|桃子|李子|棗|龍眼|荔枝|火龍果|百香果|蓮霧|楊桃|柿子|櫻桃|哈密瓜|香瓜|小番茄|聖女|釋迦|酪梨|fruit|banana|apple|berry/i.test(t);
}
export type GroupLevel = (typeof GROUP_LEVELS)[number];

export const VERDICTS = ["good", "fair", "needs_work"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = {
  good: "符合健康飲食原則",
  fair: "大致符合，還能更好",
  needs_work: "需要調整",
};

export interface DietitianFeedback {
  is_food: boolean;
  verdict: Verdict;
  score: number;
  headline: string;
  food_groups: { group: FoodGroup; level: GroupLevel; note: string }[];
  good_points: string[];
  suggestions: string[];
}

/** 追問選項：label 是按鈕上的字，hint 是給使用者比對的參考份量或說明（可為空字串） */
export interface DietitianOption {
  label: string;
  hint: string;
}

/** 追問的優先順序：缺類別 → 份量 → 烹調／調味 →（都清楚時）其他細節 */
export const QUESTION_KINDS = ["combo", "portion", "cooking", "other"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** 基礎三類（乳品、水果是加分項；油脂多在烹調裡，都不列入檢查） */
export const CORE_GROUPS = ["全穀雜糧類", "豆魚蛋肉類", "蔬菜類"] as const;
export type CoreGroup = (typeof CORE_GROUPS)[number];

/** 模型在第一輪先做的檢查：缺哪些基礎類別、份量有沒有講、烹調調味有沒有講 */
export interface QuestionChecks {
  missing_core_groups: CoreGroup[];
  portion_known: boolean;
  cooking_known: boolean;
}

export interface DietitianQuestion {
  question: string;
  kind: QuestionKind;
  /** 可以複選（例如「火鍋裡有哪些料」）；單選題例如「麵多大碗」 */
  multi: boolean;
  options: DietitianOption[];
}

/** 回答追問時，使用者自己打的補充文字上限 */
export const NOTE_MAX_CHARS = 300;

export interface DietitianAnswer {
  question: string;
  answer: string;
}

/** 第一次呼叫若資訊不足：小主廚的追問 */
export interface DietitianAskResponse {
  type: "questions";
  reply: string;
  /** 從照片辨識到的餐點內容（沒有照片時為空字串），使用者可以修改後再送出 */
  recognized: string;
  questions: DietitianQuestion[];
  model: DietitianModelId;
  usage: { input_tokens: number; output_tokens: number };
}

export interface DietitianReference {
  sources: { title: string; publisher: string; url: string }[];
  disclaimer: string;
}

export interface DietitianResponse {
  type: "result";
  reply: string;
  recognized: string;
  feedback: DietitianFeedback;
  model: DietitianModelId;
  usage: { input_tokens: number; output_tokens: number };
  reference: DietitianReference;
}

/** 每次回饋最後都要附上的參考來源與醫療提醒（固定文字，不交給模型生成） */
export const DIETITIAN_REFERENCE: DietitianReference = {
  sources: [
    {
      title: "每日飲食指南手冊",
      publisher: "衛生福利部國民健康署",
      url: "https://www.hpa.gov.tw/Pages/Detail.aspx?nodeid=485&pid=8383",
    },
    {
      title: "我的餐盤（每天早晚一杯奶、每餐水果拳頭大、菜比水果多一點、飯跟蔬菜一樣多、豆魚蛋肉一掌心、堅果種子一茶匙）",
      publisher: "衛生福利部國民健康署",
      url: "https://www.hpa.gov.tw/Pages/Detail.aspx?nodeid=1622&pid=9514",
    },
  ],
  disclaimer:
    "以上回饋由 AI 依國健署公布的一般健康成人飲食原則產生，只看餐點內容的大方向，沒有計算熱量與營養素，也沒有考慮個人疾病或特殊狀況，僅供參考，不能取代醫療建議。若你有慢性疾病、正在懷孕或哺乳、需要控制體重，或有任何飲食上的疑問，請進一步洽詢醫師或營養師等醫療專業人員。",
};

/** 備用追問：模型沒問到該問的項目時，由伺服器補上 */
const COMBO_OPTION: Record<CoreGroup, DietitianOption> = {
  全穀雜糧類: { label: "有配飯或麵", hint: "白飯、麵、吐司、地瓜等" },
  豆魚蛋肉類: { label: "有加蛋或肉", hint: "蛋、肉片、魚、豆腐等" },
  蔬菜類: { label: "有加青菜", hint: "青菜、菇類、高麗菜等" },
};

function comboQuestion(missing: CoreGroup[]): DietitianQuestion {
  return {
    question: "除了這些，還有搭配其他食物嗎？",
    kind: "combo",
    multi: true,
    options: [...missing.map((g) => COMBO_OPTION[g]), { label: "沒有其他", hint: "就只有吃這些" }],
  };
}

const PORTION_Q: DietitianQuestion = {
  question: "主食（飯、麵、冬粉等）大概吃了多少呢？",
  kind: "portion",
  multi: false,
  options: [
    { label: "半碗以下", hint: "家用飯碗半碗以內" },
    { label: "一碗", hint: "家用飯碗八分滿（約 250ml）" },
    { label: "一碗以上", hint: "滿碗、大碗麵或便當一整格以上" },
  ],
};

const COOKING_Q: DietitianQuestion = {
  question: "烹調方式和調味大概是？",
  kind: "cooking",
  multi: false,
  options: [
    { label: "清淡", hint: "清蒸、清燙、清燉，少醬" },
    { label: "一般", hint: "一般家常調味" },
    { label: "重口味", hint: "紅燒、油炸、醬汁或滷汁多" },
  ],
};

/**
 * 依營養師的檢查順序排出要問的 2 題：
 * 1. 缺基礎類別（全穀雜糧／豆魚蛋肉／蔬菜）→ 先問「有沒有搭配其他食物」
 * 2. 份量沒講 → 問份量
 * 3. 烹調、調味沒講 → 問烹調或調味
 * 優先用模型問的同類型題目（比較貼近這道菜）；模型漏問時用備用題補上；三項都清楚時用模型的其他細節題。
 */
export function fillQuestions(list: DietitianQuestion[], checks?: Partial<QuestionChecks>): DietitianQuestion[] {
  const missing = (checks?.missing_core_groups ?? []).filter((g): g is CoreGroup => CORE_GROUPS.includes(g));
  const wanted: QuestionKind[] = [];
  if (missing.length > 0) wanted.push("combo");
  if (checks?.portion_known === false) wanted.push("portion");
  if (checks?.cooking_known === false) wanted.push("cooking");

  const pool = [...list];
  const take = (kind: QuestionKind) => {
    const i = pool.findIndex((q) => q.kind === kind);
    return i >= 0 ? pool.splice(i, 1)[0] : undefined;
  };
  const backup = (kind: QuestionKind) =>
    kind === "combo" ? comboQuestion(missing) : kind === "portion" ? PORTION_Q : COOKING_Q;

  const out: DietitianQuestion[] = [];
  for (const kind of wanted) {
    if (out.length >= MAX_QUESTIONS) break;
    out.push(take(kind) ?? backup(kind));
  }
  // 還不滿 2 題：先用模型剩下的題目，再用份量／調味備用題（避免重複類型）
  while (out.length < MAX_QUESTIONS && pool.length) out.push(pool.shift()!);
  for (const kind of ["portion", "cooking"] as const) {
    if (out.length < MAX_QUESTIONS && !out.some((q) => q.kind === kind)) out.push(backup(kind));
  }
  return out.slice(0, MAX_QUESTIONS);
}
