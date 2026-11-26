// AI 營養師：前端與 /api/dietitan 共用的型別、模型清單與固定說明文字。
// 這個檔案不能放任何伺服器專用的東西（會被前端打包）。

/**
 * 可選的 OpenAI 模型（價格：每 100 萬 tokens 的美元，取自 OpenAI 官方定價頁，2026-11）
 * reasoning：是否為推理模型。推理模型要帶 reasoning.effort="none" 才不會多花推理 tokens；
 * gpt-4o-mini、gpt-4.1-mini 不是推理模型，帶了這個參數反而會被 OpenAI 拒絕。
 */
export const DIETITIAN_MODELS = [
  { id: "gpt-6-luna", label: "gpt-6-luna", note: "推薦・最省", input: 0.1, output: 0.5, reasoning: true },
  { id: "gpt-4o-mini", label: "gpt-4o-mini", note: "便宜・簡單", input: 0.15, output: 0.6, reasoning: false },
  { id: "gpt-4.1-mini", label: "gpt-4.1-mini", note: "便宜・簡單", input: 0.4, output: 1.6, reasoning: false },
  { id: "gpt-5.6-luna", label: "gpt-5.6-luna", note: "", input: 0.2, output: 1.2, reasoning: true },
  { id: "gpt-6.1-terra", label: "gpt-6.1-terra", note: "較聰明・較貴", input: 1.0, output: 5.0, reasoning: true },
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

export const MEAL_TYPES = ["早餐", "午餐", "晚餐", "點心", "一整天"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_MAX_CHARS = 500;

/** 國健署六大類食物 */
export const FOOD_GROUPS = ["全穀雜糧類", "豆魚蛋肉類", "乳品類", "蔬菜類", "水果類", "油脂與堅果種子類"] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

export const GROUP_LEVELS = ["足夠", "偏少", "沒有", "偏多"] as const;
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

export interface DietitianReference {
  sources: { title: string; publisher: string; url: string }[];
  disclaimer: string;
}

export interface DietitianResponse {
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
