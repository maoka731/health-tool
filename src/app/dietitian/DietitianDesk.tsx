"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import NotebookRings from "@/components/NotebookRings";
import {
  DEFAULT_DIETITIAN_MODEL,
  DIETITIAN_MODELS,
  MEAL_MAX_CHARS,
  MEAL_TYPES,
  VERDICT_LABEL,
  estimateCostUsd,
  isDietitianModel,
  typicalCostUsd,
  type DietitianResponse,
  type GroupLevel,
  type MealType,
} from "@/lib/dietitian";
import { STORAGE_KEYS, useStoredState } from "@/lib/storage";

const EXAMPLES: { type: MealType; text: string }[] = [
  { type: "午餐", text: "雞腿便當：白飯一碗、炸雞腿、滷蛋、高麗菜、豆干，配一杯半糖紅茶" },
  { type: "早餐", text: "便利商店的鮪魚飯糰、一杯無糖豆漿、一根香蕉" },
  { type: "晚餐", text: "牛肉麵一碗，加一盤燙青菜" },
  { type: "一整天", text: "早餐蛋餅加奶茶；午餐自助餐：糙米飯、清蒸魚、兩樣青菜；下午一杯珍奶；晚餐火鍋" },
];

export default function DietitianDesk() {
  const [apiKey, setApiKey] = useStoredState<string>(STORAGE_KEYS.openaiKey, "");
  const [storedModel, setModel] = useStoredState<string>(STORAGE_KEYS.dietitianModel, DEFAULT_DIETITIAN_MODEL);
  const model = isDietitianModel(storedModel) ? storedModel : DEFAULT_DIETITIAN_MODEL;

  const [mealType, setMealType] = useState<MealType>("午餐");
  const [meal, setMeal] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DietitianResponse | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const hasKey = apiKey.length > 0;
  const canSubmit = hasKey && meal.trim().length >= 2 && !loading;

  async function analyze(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dietitan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openai-key": apiKey },
        body: JSON.stringify({ meal: meal.trim(), mealType, model }),
      });
      const data = (await res.json().catch(() => null)) as (DietitianResponse & { error?: string }) | null;
      if (!res.ok || !data || data.error) throw new Error(data?.error ?? "發生錯誤，請再試一次。");
      setResult(data);
      requestAnimationFrame(() =>
        document.getElementById("dietitian-result")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "發生錯誤，請再試一次。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      <PageTitle hasKey={hasKey} onOpenSettings={() => setSettingsOpen(true)} />
      {settingsOpen && <SettingsDialog apiKey={apiKey} onSave={setApiKey} onClose={() => setSettingsOpen(false)} />}

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* 輸入：筆記本 */}
        <section className="relative lg:col-span-5" aria-labelledby="meal-title">
          <div className="notebook-back" aria-hidden />
          <form onSubmit={analyze} className="notebook flex flex-col px-5 pt-12 pb-6 sm:px-7">
            <NotebookRings compact />
            <h2 id="meal-title" className="font-display text-2xl text-brick">
              今天吃了什麼？
            </h2>
            <p className="mt-1 text-sm text-ink-soft">像跟朋友聊天一樣寫下來就好，份量大概描述即可。</p>

            <fieldset className="mt-4">
              <legend className="mb-1.5 text-sm font-bold tracking-widest text-ink">餐別</legend>
              <div className="flex flex-wrap gap-1.5">
                {MEAL_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={mealType === t}
                    onClick={() => setMealType(t)}
                    className={`rounded-full border-2 px-3 py-1 text-sm font-bold transition ${
                      mealType === t
                        ? "border-ink bg-brick text-paper-light shadow-[0_2px_0_#3e3a35]"
                        : "border-ink/25 bg-[#fffaf0] text-ink hover:border-ink/60"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="mt-4 block">
              <span className="mb-1.5 flex items-baseline justify-between text-sm font-bold tracking-widest text-ink">
                餐點內容
                <span className={`text-xs font-normal tracking-normal ${meal.length > MEAL_MAX_CHARS ? "text-brick" : "text-ink-soft"}`}>
                  {meal.length} / {MEAL_MAX_CHARS}
                </span>
              </span>
              <textarea
                value={meal}
                onChange={(e) => setMeal(e.target.value.slice(0, MEAL_MAX_CHARS))}
                rows={5}
                placeholder="例如：滷肉飯小碗、燙青菜、貢丸湯，飯後一杯無糖綠茶"
                className="retro-input resize-y leading-relaxed placeholder:text-ink/35"
              />
            </label>

            <div className="mt-3">
              <p className="mb-1.5 text-xs text-ink-soft">不知道怎麼寫？點一個範例試試：</p>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex.text}
                    type="button"
                    onClick={() => {
                      setMealType(ex.type);
                      setMeal(ex.text);
                    }}
                    className="rounded-lg border border-dashed border-ink/30 bg-[#fffaf0] px-2 py-1 text-left text-xs text-ink-soft hover:border-ink/60 hover:text-ink"
                  >
                    {ex.type}・{ex.text.slice(0, 10)}…
                  </button>
                ))}
              </div>
            </div>

            {/* 使用的模型：放在送出按鈕旁，方便每次切換 */}
            <label className="mt-5 block">
              <span className="mb-1.5 flex items-baseline justify-between text-sm font-bold tracking-widest text-ink">
                使用的模型
                <span className="text-xs font-normal tracking-normal text-ink-soft">
                  每次約 US${typicalCostUsd(model).toFixed(4)}
                </span>
              </span>
              <select value={model} onChange={(e) => setModel(e.target.value)} className="retro-input py-2! text-base!">
                {DIETITIAN_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {m.note ? `（${m.note}）` : ""}
                  </option>
                ))}
              </select>
            </label>

            <div className="h-5 shrink-0" aria-hidden />
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-ink bg-sea py-3 font-[family-name:var(--font-chiron)] text-xl font-black text-paper-light shadow-[0_3px_0_#3e3a35] outline-[1.5px] outline-offset-[-5px] outline-paper-light/70 outline-dashed transition hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
            >
              {loading ? "營養師看餐盤中…" : "請營養師看看 →"}
            </button>
            {!hasKey && (
              <p className="mt-2.5 text-center text-sm text-ink-soft">
                還沒設定 OpenAI API 金鑰，
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="font-bold text-brick underline decoration-dotted underline-offset-4"
                >
                  到設定貼上金鑰
                </button>
                就能開始。
              </p>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-lg border-2 border-brick/40 bg-brick/10 px-3 py-2 text-sm text-brick">
                {error}
              </p>
            )}
          </form>
        </section>

        {/* 結果 */}
        <section id="dietitian-result" className="scroll-mt-24 lg:col-span-7" aria-live="polite" aria-label="營養師回饋">
          {loading ? <Thinking /> : result ? <Feedback result={result} /> : <EmptyState />}
        </section>
      </div>
    </div>
  );
}

function PageTitle({ hasKey, onOpenSettings }: { hasKey: boolean; onOpenSettings: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <Image
          src="/images/mascot.png"
          alt=""
          width={162}
          height={168}
          className="h-20 w-auto shrink-0 drop-shadow-[2px_3px_0_rgb(62_58_53/0.15)] sm:h-24"
        />
        <div>
          <p className="text-xs font-bold tracking-[0.3em] text-ink-soft">AI DIETITIAN</p>
          <h1 className="font-[family-name:var(--font-chiron)] text-3xl font-black text-brick [text-shadow:2px_2px_0_rgb(62_58_53/0.15)] sm:text-4xl">
            AI 營養師
          </h1>
          <p className="mt-1 text-sm text-ink sm:text-base">說說今天吃了什麼，營養師依國健署飲食指南幫你打分數、給建議。</p>
        </div>
      </div>
      {/* 設定：低調的小按鈕，點開才看到金鑰設定 */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-haspopup="dialog"
        className="ml-auto flex items-center gap-2 rounded-full border-2 border-ink/25 bg-[#fffaf0] px-3.5 py-1.5 text-sm font-bold text-ink-soft transition hover:border-ink hover:text-ink"
      >
        <span aria-hidden>⚙️</span>設定
        <span
          className={`h-2 w-2 rounded-full ${hasKey ? "bg-leaf" : "bg-brick"}`}
          title={hasKey ? "已設定 API 金鑰" : "尚未設定 API 金鑰"}
          aria-label={hasKey ? "已設定 API 金鑰" : "尚未設定 API 金鑰"}
        />
      </button>
    </div>
  );
}

/** 設定視窗：BYOK 金鑰存在這台裝置的瀏覽器，只在分析時帶給本站 API 轉送給 OpenAI */
function SettingsDialog({
  apiKey,
  onSave,
  onClose,
}: {
  apiKey: string;
  onSave: (v: string) => void;
  onClose: () => void;
}) {
  const hasKey = apiKey.length > 0;
  const [draft, setDraft] = useState("");
  const [show, setShow] = useState(false);
  const draftOk = /^sk-[\w-]{16,}$/.test(draft.trim());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
        className="pop-in relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-ink bg-[#fffaf0] px-5 pt-5 pb-6 shadow-[4px_5px_0_rgb(62_58_53/0.3)] sm:px-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉設定"
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-paper-light text-lg text-ink hover:bg-mustard/40"
        >
          ×
        </button>
        <h2 id="settings-title" className="flex items-center gap-2 pr-10 font-display text-xl text-brick">
          <span aria-hidden>⚙️</span>設定
        </h2>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-bold text-ink">OpenAI API 金鑰</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${hasKey ? "bg-leaf/20 text-leaf" : "bg-brick/15 text-brick"}`}>
            {hasKey ? `已設定（sk-…${apiKey.slice(-4)}）` : "尚未設定"}
          </span>
        </div>

        <label className="mt-3 block">
          <span className="mb-1.5 block text-sm text-ink-soft">{hasKey ? "要換一把新的金鑰，貼在這裡：" : "貼上你的 API 金鑰："}</span>
          <div className="flex gap-2">
            <input
              type={show ? "text" : "password"}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="sk-..."
              autoComplete="off"
              spellCheck={false}
              autoFocus
              className="retro-input min-w-0 flex-1 font-mono text-base! placeholder:text-ink/35"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="shrink-0 rounded-lg border-2 border-ink/30 bg-[#fffaf0] px-3 text-sm font-bold text-ink-soft hover:border-ink"
            >
              {show ? "隱藏" : "顯示"}
            </button>
          </div>
        </label>
        {draft && !draftOk && <p className="mt-1 text-xs text-brick">金鑰格式看起來不對，應該是 sk- 開頭的一長串文字。</p>}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!draftOk}
            onClick={() => {
              onSave(draft.trim());
              onClose();
            }}
            className="rounded-full border-2 border-ink bg-brick px-4 py-1.5 text-sm font-bold text-paper-light shadow-[0_2px_0_#3e3a35] transition active:translate-y-0.5 active:shadow-none disabled:opacity-40"
          >
            儲存在這台裝置
          </button>
          {hasKey && (
            <button
              type="button"
              onClick={() => onSave("")}
              className="rounded-full border-2 border-ink/30 bg-[#fffaf0] px-4 py-1.5 text-sm font-bold text-ink-soft hover:border-brick hover:text-brick"
            >
              清除金鑰
            </button>
          )}
        </div>

        <ul className="mt-5 space-y-1 border-t border-dashed border-ink/20 pt-4 text-xs leading-relaxed text-ink-soft">
          <li>・金鑰只存在你這台裝置的瀏覽器（localStorage），本站伺服器不會保存或記錄。</li>
          <li>・每次分析時，金鑰會經由本站 API 轉送給 OpenAI，費用由你的 OpenAI 帳戶支付。</li>
          <li>・在公用或別人的電腦上使用後，記得按「清除金鑰」。</li>
          <li>
            ・還沒有金鑰？到{" "}
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="font-bold text-sea underline underline-offset-2">
              OpenAI 金鑰管理頁
            </a>{" "}
            建立一把，並在帳戶中設定付款方式。
          </li>
        </ul>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="retro-card flex min-h-80 flex-col items-center justify-center gap-3 p-8 text-center">
      <Image src="/images/mascot-face-happy.png" alt="" width={69} height={64} className="h-16 w-auto" />
      <p className="font-display text-xl text-brick">營養師在月台等你～</p>
      <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
        在左邊寫下這一餐吃了什麼，按「請營養師看看」，就會收到分數、六大類食物檢查和改善小建議。
      </p>
    </div>
  );
}

function Thinking() {
  return (
    <div className="retro-card flex min-h-80 flex-col items-center justify-center gap-3 p-8 text-center">
      <Image src="/images/mascot-face-thinking.png" alt="" width={67} height={62} className="h-16 w-auto animate-bounce" />
      <p className="font-display text-xl text-brick">營養師正在看你的餐盤…</p>
      <p className="text-sm text-ink-soft">通常 5–15 秒就好。</p>
    </div>
  );
}

const LEVEL_STYLE: Record<GroupLevel, string> = {
  足夠: "bg-leaf/20 text-leaf",
  偏少: "bg-mustard/30 text-[#9a6a10]",
  沒有: "bg-ink/10 text-ink-soft",
  偏多: "bg-brick/15 text-brick",
};

function Feedback({ result }: { result: DietitianResponse }) {
  const { feedback: f, usage, model, reference } = result;
  const cost = estimateCostUsd(model, usage.input_tokens, usage.output_tokens);
  const tone = f.verdict === "good" ? "#4c7f49" : f.verdict === "fair" ? "#c98a12" : "#b5452b";
  const R = 42;
  const C = 2 * Math.PI * R;

  return (
    <article className="retro-card pop-in px-5 py-6 sm:px-7">
      {f.is_food ? (
        <>
          {/* 分數＋總評 */}
          <div className="flex flex-wrap items-center gap-5">
            <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`健康分數 ${f.score} 分`}>
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(62 58 53 / 0.12)" strokeWidth="9" />
                <circle
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={tone}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={`${(C * f.score) / 100} ${C}`}
                />
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-[family-name:var(--font-chiron)] text-4xl leading-none font-black" style={{ color: tone }}>
                  {f.score}
                </span>
                <span className="text-xs font-bold text-ink-soft">/ 100 分</span>
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-block rounded-full px-3 py-1 text-sm font-bold text-white" style={{ background: tone }}>
                {VERDICT_LABEL[f.verdict]}
              </span>
              <p className="mt-2 font-[family-name:var(--font-chiron)] text-xl leading-snug font-black text-ink sm:text-2xl">
                {f.headline}
              </p>
            </div>
          </div>

          {/* 六大類 */}
          <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">六大類食物檢查</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {f.food_groups.map((g) => (
              <li key={g.group} className="flex items-start gap-2 rounded-xl border-2 border-dashed border-ink/15 bg-[#fffaf0] px-3 py-2">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${LEVEL_STYLE[g.level]}`}>{g.level}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{g.group}</span>
                  {g.note && <span className="block text-xs leading-relaxed text-ink-soft">{g.note}</span>}
                </span>
              </li>
            ))}
          </ul>

          {f.good_points.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">做得好的地方</h3>
              <ul className="mt-2 space-y-1.5">
                {f.good_points.map((p) => (
                  <li key={p} className="flex gap-2 text-ink">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-leaf text-[11px] text-white" aria-hidden>
                      ✓
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">營養師的小建議</h3>
          <ol className="mt-2 space-y-2">
            {f.suggestions.map((s, i) => (
              <li key={s} className="flex gap-2.5 rounded-xl bg-mustard/15 px-3 py-2.5 text-ink">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brick font-[family-name:var(--font-chiron)] text-sm font-black text-white">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{s}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="flex items-center gap-3">
          <Image src="/images/mascot-face-surprised.png" alt="" width={64} height={56} className="h-14 w-auto" />
          <p className="font-bold text-ink">{f.headline || "看起來這段內容不是在描述餐點喔，請寫下你吃了哪些食物。"}</p>
        </div>
      )}

      {/* 參考來源與醫療提醒：每次回饋都固定附上 */}
      <footer className="mt-7 rounded-xl border-2 border-ink/20 bg-paper/50 px-4 py-3.5 text-xs leading-relaxed text-ink-soft">
        <p className="font-bold text-ink">📚 參考來源</p>
        <ul className="mt-1 space-y-0.5">
          {reference.sources.map((s) => (
            <li key={s.url}>
              ・{s.publisher}〈
              <a href={s.url} target="_blank" rel="noreferrer" className="text-sea underline underline-offset-2">
                {s.title}
              </a>
              〉
            </li>
          ))}
        </ul>
        <p className="mt-2.5 font-bold text-ink">⚠️ 溫馨提醒</p>
        <p className="mt-1">{reference.disclaimer}</p>
        <p className="mt-2.5 border-t border-dashed border-ink/20 pt-2 text-[11px]">
          本次使用 {model}・輸入 {usage.input_tokens.toLocaleString()} + 輸出 {usage.output_tokens.toLocaleString()} tokens・約 US$
          {cost.toFixed(5)}（依 OpenAI 官方定價估算，實際以 OpenAI 帳單為準）
        </p>
      </footer>
    </article>
  );
}
