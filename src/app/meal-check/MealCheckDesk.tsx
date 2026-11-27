"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  DEFAULT_DIETITIAN_MODEL,
  DIETITIAN_MODELS,
  IMAGE_MAX_SIDE,
  NOTE_MAX_CHARS,
  RECOGNIZED_MAX_CHARS,
  MEAL_MAX_CHARS,
  MEAL_TYPES,
  VERDICT_LABEL,
  dietitianModel,
  estimateCostUsd,
  isDietitianModel,
  typicalCostUsd,
  type DietitianAskResponse,
  type DietitianModelId,
  type DietitianQuestion,
  type DietitianResponse,
  type GroupLevel,
  type MealType,
} from "@/lib/dietitian";
import { STORAGE_KEYS, useStoredState } from "@/lib/storage";

/**
 * 詢問範例：照小主廚的檢查順序設計（各類吃了什麼 → 份量 → 烹調與調味），
 * 使用者照著填，小主廚就能少問、評得更準。「＿＿」是要自己填的地方。
 */
const TEMPLATES: { title: string; meal?: MealType; text: string }[] = [
  {
    title: "便當・自助餐",
    text: "主食：白飯（半碗／一碗／一碗以上）\n主菜：＿＿（炸的／滷的／烤的／蒸的）\n配菜：＿＿、＿＿（青菜約＿＿份）\n醬汁：（有淋滷汁／沒有）",
  },
  {
    title: "麵食・小吃",
    text: "麵／飯：＿＿（小碗／大碗）\n配料：＿＿（例如：滷蛋、肉片、青菜）\n口味：（清燉／紅燒／乾拌）\n湯：喝了（幾口／半碗／全部）",
  },
  {
    title: "泡麵・速食",
    text: "＿＿（泡麵一包／漢堡一個）\n有加：＿＿（蛋／青菜／肉片／沒有加）\n調味：調味包加了（全部／一半）、湯喝了（幾口／半碗／全部）",
  },
  {
    title: "早餐店",
    meal: "早餐",
    text: "主食：＿＿（蛋餅／吐司／漢堡）＿＿份\n配料：＿＿（蛋、火腿、生菜）\n醬料：（有加醬／少醬／沒加）\n飲料：＿＿（無糖／半糖／全糖）",
  },
  {
    title: "便利商店",
    text: "主食：＿＿（飯糰／便當／麵）\n蛋白質：＿＿（茶葉蛋／雞胸肉／豆漿／沒有）\n蔬菜：＿＿（沙拉／燙青菜／沒有）\n醬料、飲料：＿＿",
  },
  {
    title: "火鍋",
    text: "湯底：＿＿（清湯／麻辣／番茄）\n料：＿＿（肉片／海鮮／豆腐）、青菜＿＿份\n主食：＿＿（白飯／冬粉／沒有）\n沾醬：（多／少／沒沾）、湯喝了（幾口／半碗／全部）",
  },
  {
    title: "一整天",
    meal: "一整天",
    text: "早餐：＿＿\n午餐：＿＿\n晚餐：＿＿\n點心：＿＿\n（每餐盡量寫份量和煮法）",
  },
];

type Msg =
  | { id: number; role: "chef"; text: string }
  | { id: number; role: "user"; text: string; tag?: string; image?: string }
  | {
      id: number;
      role: "questions";
      questions: DietitianQuestion[];
      recognized: string;
    }
  | { id: number; role: "result"; result: DietitianResponse };

type Phase = "compose" | "thinking" | "questions" | "done";
/** 不含 id 的訊息（對 union 逐一 Omit） */
type NewMsg = Msg extends infer M
  ? M extends Msg
    ? Omit<M, "id">
    : never
  : never;

const GREETING =
  "嗨！我是健康列車的小主廚🍱 跟我說說你吃了什麼吧～ 有寫到「吃了哪些、份量多少、怎麼煮的」會評得更準喔！輸入框下面可以切換餐別、加照片，不知道怎麼寫就點「💡 詢問範例」。";
const UNSURE = "不確定";

/** 在瀏覽器把照片縮到長邊 1024px、轉成 JPEG data URL（省 tokens、也避免上傳太大） */
async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const scale = Math.min(
    1,
    IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
  );
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("瀏覽器無法處理這張照片。");
  ctx.fillStyle = "#fff"; // 透明背景（PNG）轉 JPEG 時補白底
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export default function MealCheckDesk() {
  const [apiKey, setApiKey] = useStoredState<string>(
    STORAGE_KEYS.openaiKey,
    "",
  );
  const [storedModel, setModel] = useStoredState<string>(
    STORAGE_KEYS.dietitianModel,
    DEFAULT_DIETITIAN_MODEL,
  );
  const model = isDietitianModel(storedModel)
    ? storedModel
    : DEFAULT_DIETITIAN_MODEL;

  const [mealType, setMealType] = useState<MealType>("午餐");
  const [draft, setDraft] = useState("");
  const [meal, setMeal] = useState(""); // 已送出的餐點描述
  const [photo, setPhoto] = useState<string | null>(null); // 縮好的照片（非必填）
  const [photoBusy, setPhotoBusy] = useState(false);
  const [seen, setSeen] = useState(""); // 照片辨識結果（使用者可修改）
  const [messages, setMessages] = useState<Msg[]>([
    { id: 0, role: "chef", text: GREETING },
  ]);
  const [phase, setPhase] = useState<Phase>("compose");
  const [answers, setAnswers] = useState<Record<number, string[]>>({});
  const [usage, setUsage] = useState({ input_tokens: 0, output_tokens: 0 });
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const hasKey = apiKey.length > 0;
  const visionOk = dietitianModel(model).vision;
  const answering = phase === "questions";
  const picked = Object.values(answers).some((v) => v.length > 0);
  const canSend = answering
    ? hasKey && (draft.trim().length > 0 || picked)
    : hasKey &&
      phase === "compose" &&
      !photoBusy &&
      (draft.trim().length >= 2 || !!photo) &&
      (!photo || visionOk);
  const pendingQuestions = [...messages]
    .reverse()
    .find((m) => m.role === "questions") as
    Extract<Msg, { role: "questions" }> | undefined;

  const push = (...list: NewMsg[]) =>
    setMessages((prev) => [
      ...prev,
      ...list.map((m) => ({ ...m, id: nextId.current++ }) as Msg),
    ]);

  // 有新訊息就捲到最新一則
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, phase]);

  async function callApi(
    body: object,
  ): Promise<DietitianAskResponse | DietitianResponse> {
    const res = await fetch("/api/dietitan", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-openai-key": apiKey },
      body: JSON.stringify({ ...body, mealType, model }),
    });
    const data = (await res.json().catch(() => null)) as
      ((DietitianAskResponse | DietitianResponse) & { error?: string }) | null;
    if (!res.ok || !data || data.error)
      throw new Error(data?.error ?? "發生錯誤，請再試一次。");
    setUsage((u) => ({
      input_tokens: u.input_tokens + data.usage.input_tokens,
      output_tokens: u.output_tokens + data.usage.output_tokens,
    }));
    return data;
  }

  // 套用範例模板：填入文字、切換對應餐別，並選取第一個「＿＿」方便直接輸入
  function applyTemplate(t: (typeof TEMPLATES)[number]) {
    setDraft(t.text);
    if (t.meal) setMealType(t.meal);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
      const at = t.text.indexOf("＿＿");
      if (at >= 0) el.setSelectionRange(at, at + 2);
    });
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) return setError("請選擇照片檔案。");
    setPhotoBusy(true);
    try {
      setPhoto(await shrinkPhoto(file));
    } catch {
      setError("這張照片讀不出來，請換一張 JPG 或 PNG 照片。");
    } finally {
      setPhotoBusy(false);
    }
  }

  function showResult(r: DietitianResponse, showSeen: boolean) {
    if (showSeen && r.recognized)
      push({ role: "chef", text: `📷 我從照片看到：${r.recognized}` });
    push({ role: "chef", text: r.reply }, { role: "result", result: r });
    setPhase("done");
  }

  // 第 1 次呼叫：小主廚判斷要追問（最多 2 題）還是直接給結果
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    const text = draft.trim();
    const img = photo;
    setMeal(text);
    setError(null);
    setDraft("");
    push({ role: "user", text, tag: mealType, image: img ?? undefined });
    setPhase("thinking");
    try {
      const r = await callApi({
        stage: "ask",
        meal: text,
        image: img ?? undefined,
      });
      setPhoto(null); // 照片只送這一次，下一輪改用文字辨識結果
      if (r.type === "questions") {
        setAnswers({});
        setSeen(r.recognized);
        push(
          { role: "chef", text: r.reply },
          {
            role: "questions",
            questions: r.questions,
            recognized: r.recognized,
          },
        );
        setPhase("questions");
      } else showResult(r, true);
    } catch (err) {
      // 失敗時把剛剛的訊息收回（照片、文字都放回去），讓使用者修改後再送一次
      setMessages((prev) => prev.slice(0, -1));
      setDraft(text);
      setPhase("compose");
      setError(err instanceof Error ? err.message : "發生錯誤，請再試一次。");
    }
  }

  // 第 2 次呼叫：帶著回答（點選的選項＋自己打的字，或跳過）拿最終結果
  async function finish(skip: boolean) {
    if (!pendingQuestions || phase !== "questions") return;
    const note = skip ? "" : draft.trim();
    const qa = pendingQuestions.questions.map((q, i) => ({
      question: q.question,
      answer: skip ? UNSURE : (answers[i] ?? []).join("、") || UNSURE,
    }));
    const pickedText = qa
      .filter((a) => a.answer !== UNSURE)
      .map((a) => a.answer)
      .join("・");
    setError(null);
    setDraft("");
    push({
      role: "user",
      text: skip
        ? "跳過，直接幫我分析吧！"
        : [pickedText, note].filter(Boolean).join("\n"),
    });
    setPhase("thinking");
    try {
      const r = await callApi({
        stage: "final",
        meal,
        recognized: seen,
        answers: qa,
        note,
      });
      if (r.type === "result") showResult(r, false);
      else throw new Error("小主廚的回覆格式有誤，請再試一次。");
    } catch (err) {
      setMessages((prev) => prev.slice(0, -1));
      setDraft(note);
      setPhase("questions");
      setError(err instanceof Error ? err.message : "發生錯誤，請再試一次。");
    }
  }

  function restart() {
    setMessages([
      {
        id: nextId.current++,
        role: "chef",
        text: "好呀～再來聊下一餐吧！記得在輸入框下面切換餐別喔。",
      },
    ]);
    setDraft("");
    setMeal("");
    setPhoto(null);
    setSeen("");
    setAnswers({});
    setUsage({ input_tokens: 0, output_tokens: 0 });
    setError(null);
    setPhase("compose");
  }

  return (
    <div className="mt-8 space-y-6">
      <PageTitle hasKey={hasKey} onOpenSettings={() => setSettingsOpen(true)} />
      {settingsOpen && (
        <SettingsDialog
          apiKey={apiKey}
          onSave={setApiKey}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <section
        className="retro-card mx-auto max-w-3xl px-3 pt-5 pb-4 sm:px-6"
        aria-label="和小主廚聊聊"
      >
        {/* 對話 */}
        <ol className="space-y-4" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id}>
              {m.role === "chef" && <ChefBubble>{m.text}</ChefBubble>}
              {m.role === "user" && (
                <UserBubble tag={m.tag} image={m.image}>
                  {m.text}
                </UserBubble>
              )}
              {m.role === "questions" && (
                <ChefBubble wide>
                  <QuestionCard
                    recognized={m.recognized}
                    seen={seen}
                    onSeen={setSeen}
                    questions={m.questions}
                    answers={answers}
                    active={phase === "questions" && m === pendingQuestions}
                    onToggle={(i, v, multi) =>
                      setAnswers((a) => {
                        const cur = a[i] ?? [];
                        const has = cur.includes(v);
                        // 「不確定」「沒有其他」和其他選項互斥；單選題點別的就換掉
                        const solo = (x: string) =>
                          x === UNSURE || /^沒有/.test(x);
                        const next = has
                          ? cur.filter((x) => x !== v)
                          : solo(v) || !multi
                            ? [v]
                            : [...cur.filter((x) => !solo(x)), v];
                        return { ...a, [i]: next };
                      })
                    }
                    onSkip={() => finish(true)}
                    draft={draft}
                    onDraft={setDraft}
                    onSend={() => finish(false)}
                    canSend={canSend}
                  />
                </ChefBubble>
              )}
              {m.role === "result" && (
                <div className="sm:pl-14">
                  <Feedback result={m.result} usage={usage} />
                </div>
              )}
            </li>
          ))}
          {phase === "thinking" && (
            <li>
              <ChefBubble thinking>小主廚翻菜單中</ChefBubble>
            </li>
          )}
        </ol>
        <div ref={endRef} />

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border-2 border-brick/40 bg-brick/10 px-3 py-2 text-sm text-brick"
          >
            {error}
          </p>
        )}

        {/* 輸入區：像聊天 App 的單一輸入框；下方一列小工具：照片、餐別、詢問範例、模型、送出 */}
        {phase === "compose" && (
          <form onSubmit={send} className="mt-6">
            <div className="relative rounded-[1.6rem] border-2 border-ink/25 bg-white/80 py-2 pr-2 pl-4 shadow-[0_2px_0_rgb(62_58_53/0.08)] transition focus-within:border-ink/60">
              {(photo || photoBusy) && (
                <div className="relative mt-1 mb-1 inline-block">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機照片預覽（data URL）
                    <img
                      src={photo}
                      alt="準備上傳的餐點照片"
                      className="h-20 w-auto rounded-xl border-2 border-ink/15"
                    />
                  ) : (
                    <span className="flex h-20 w-24 items-center justify-center rounded-xl border-2 border-dashed border-ink/20 text-xs text-ink-soft">
                      處理中…
                    </span>
                  )}
                  {photo && (
                    <button
                      type="button"
                      onClick={() => setPhoto(null)}
                      aria-label="移除照片"
                      className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-ink bg-paper-light text-sm leading-none text-ink hover:bg-mustard/40"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}
              <label className="block">
                <span className="sr-only">餐點內容</span>
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value.slice(0, MEAL_MAX_CHARS));
                    // 不支援 field-sizing 的瀏覽器（如舊版 Safari）：依內容自動長高
                    e.target.style.height = "auto";
                    e.target.style.height = `${e.target.scrollHeight}px`;
                  }}
                  onKeyDown={(e) => {
                    // Enter 送出、Shift+Enter 換行；中文輸入法選字中（isComposing）不送出
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      send(e);
                    }
                  }}
                  rows={1}
                  placeholder={
                    photo
                      ? "想補充什麼嗎？（可以不寫）"
                      : "跟小主廚說說你吃了什麼…"
                  }
                  className="field-sizing-content max-h-40 min-h-11 w-full resize-none bg-transparent py-2 text-base leading-relaxed text-ink outline-none placeholder:text-ink/35"
                />
              </label>
              <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                {/* 上傳照片（非必填）：手機會出現拍照或選相簿 */}
                <label
                  className="flex h-9 cursor-pointer items-center gap-1 rounded-full px-2 text-sm text-ink-soft transition hover:bg-ink/5 hover:text-ink"
                  title="加入餐點照片（非必填）"
                >
                  <span aria-hidden className="text-lg">
                    📷
                  </span>
                  <span className="hidden sm:inline">
                    {photo ? "換一張" : "照片"}
                  </span>
                  <span className="sr-only">加入餐點照片（非必填）</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <MealPicker value={mealType} onChange={setMealType} />
                <TemplatePicker onPick={applyTemplate} />
                <div className="ml-auto flex items-center gap-1">
                  {draft.length > MEAL_MAX_CHARS * 0.8 && (
                    <span className="text-xs text-ink-soft">
                      {draft.length} / {MEAL_MAX_CHARS}
                    </span>
                  )}
                  <ModelPicker model={model} onChange={setModel} />
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="傳給小主廚"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sea text-xl font-black text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-ink/20"
                  >
                    ↑
                  </button>
                </div>
              </div>
            </div>
            {photo && !visionOk && (
              <p className="mt-2 text-center text-sm text-brick">
                {model} 不支援照片分析（圖片費用太高），
                <button
                  type="button"
                  onClick={() => setModel(DEFAULT_DIETITIAN_MODEL)}
                  className="font-bold underline decoration-dotted underline-offset-4"
                >
                  換成 {DEFAULT_DIETITIAN_MODEL}
                </button>
                或移除照片。
              </p>
            )}
            <p className="mt-2 text-center text-xs text-ink-soft">
              {photo && hasKey && (
                <span className="block">
                  照片只用於這次分析，經本站轉送 OpenAI，不會保存。
                </span>
              )}
              {hasKey ? (
                "小主廚可能會出錯，結果僅供參考。Enter 送出，Shift + Enter 換行。"
              ) : (
                <>
                  還沒設定 OpenAI API 金鑰，
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="font-bold text-brick underline decoration-dotted underline-offset-4"
                  >
                    到設定貼上金鑰
                  </button>
                  就能開始。
                </>
              )}
            </p>
          </form>
        )}

        {phase === "done" && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={restart}
              className="rounded-full border-2 border-ink bg-[#fffaf0] px-5 py-2 font-bold text-ink shadow-[0_2px_0_#3e3a35] transition hover:bg-mustard/30 active:translate-y-0.5 active:shadow-none"
            >
              ↺ 再聊另一餐
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/** 輸入框下方的小選單：點按鈕往下展開，點外面或按 Esc 收起 */
function Popover({
  label,
  trigger,
  align = "left",
  width = "sm:w-64",
  children,
}: {
  label: string;
  trigger: ReactNode;
  align?: "left" | "right";
  width?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="sm:relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className={`flex h-9 items-center gap-1 rounded-full px-1.5 text-sm sm:px-2.5 transition hover:bg-ink/5 hover:text-ink ${
          open ? "bg-ink/5 text-ink" : "text-ink-soft"
        }`}
      >
        {trigger}
        <span
          aria-hidden
          className={`text-xs transition ${open ? "rotate-180" : ""}`}
        >
          ⌄
        </span>
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={label}
          // 手機：貼齊整個輸入框寬度，避免超出螢幕；平板以上：對齊按鈕
          className={`pop-in absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-xl border-2 border-ink bg-[#fffaf0] py-1 shadow-[3px_4px_0_rgb(62_58_53/0.2)] sm:inset-x-auto ${width} ${
            align === "right" ? "sm:right-0" : "sm:left-0"
          }`}
        >
          {children(() => setOpen(false))}
        </ul>
      )}
    </div>
  );
}

function PopoverItem({
  selected = false,
  onClick,
  title,
  sub,
}: {
  selected?: boolean;
  onClick: () => void;
  title: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <li role="option" aria-selected={selected}>
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left transition hover:bg-mustard/20 ${selected ? "bg-mustard/15" : ""}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">{title}</span>
          {sub && (
            <span className="line-clamp-2 text-xs leading-snug text-ink-soft">
              {sub}
            </span>
          )}
        </span>
        {selected && (
          <span className="text-sea" aria-hidden>
            ✓
          </span>
        )}
      </button>
    </li>
  );
}

/** 餐別：直接選，不經過 AI */
function MealPicker({
  value,
  onChange,
}: {
  value: MealType;
  onChange: (t: MealType) => void;
}) {
  return (
    <Popover
      label="這是哪一餐"
      width="sm:w-40"
      trigger={<span className="font-bold text-brick">{value}</span>}
    >
      {(close) =>
        MEAL_TYPES.map((t) => (
          <PopoverItem
            key={t}
            selected={t === value}
            title={t}
            onClick={() => {
              onChange(t);
              close();
            }}
          />
        ))
      }
    </Popover>
  );
}

/** 詢問範例：選一個模板套用到輸入框 */
function TemplatePicker({
  onPick,
}: {
  onPick: (t: (typeof TEMPLATES)[number]) => void;
}) {
  return (
    <Popover
      label="詢問範例"
      width="sm:w-80"
      trigger={
        <>
          <span aria-hidden>💡</span>
          <span className="hidden sm:inline">詢問範例</span>
        </>
      }
    >
      {(close) =>
        TEMPLATES.map((t) => (
          <PopoverItem
            key={t.title}
            title={t.title}
            sub={t.text.replace(/\n/g, "／")}
            onClick={() => {
              onPick(t);
              close();
            }}
          />
        ))
      }
    </Popover>
  );
}

/** 模型選單：像 ChatGPT／Claude 一樣只顯示目前模型，點開才切換 */
function ModelPicker({
  model,
  onChange,
}: {
  model: DietitianModelId;
  onChange: (id: string) => void;
}) {
  return (
    <Popover
      label="使用的模型"
      align="right"
      width="sm:w-64"
      trigger={<span className="text-xs sm:text-sm">{model}</span>}
    >
      {(close) =>
        DIETITIAN_MODELS.map((m) => (
          <PopoverItem
            key={m.id}
            selected={m.id === model}
            title={m.label}
            sub={
              <>
                {m.note ? `${m.note}・` : ""}每次約 US$
                {typicalCostUsd(m.id).toFixed(4)}
                {!m.vision && "・不支援照片"}
              </>
            }
            onClick={() => {
              onChange(m.id);
              close();
            }}
          />
        ))
      }
    </Popover>
  );
}

/** 小主廚的對話泡泡（左側大頭貼） */
function ChefBubble({
  children,
  wide = false,
  thinking = false,
}: {
  children: ReactNode;
  wide?: boolean;
  thinking?: boolean;
}) {
  return (
    <div className="flex items-start gap-2 sm:gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-ink bg-mustard/30 sm:h-11 sm:w-11">
        <Image
          src={
            thinking
              ? "/images/mascot-face-thinking.png"
              : "/images/mascot-face-happy.png"
          }
          alt="小主廚"
          width={69}
          height={64}
          className="h-[78%] w-auto"
        />
      </span>
      <div
        className={`pop-in rounded-2xl rounded-tl-sm border-2 border-ink/20 bg-white/70 px-3.5 py-2.5 leading-relaxed text-ink ${
          wide ? "min-w-0 flex-1" : "max-w-[85%]"
        }`}
      >
        {children}
        {thinking && <TypingDots />}
      </div>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="ml-1 inline-flex gap-0.5 align-middle" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-soft"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

/** 使用者的對話泡泡（右側） */
function UserBubble({
  children,
  tag,
  image,
}: {
  children: ReactNode;
  tag?: string;
  image?: string;
}) {
  return (
    <div className="flex justify-end">
      <div className="pop-in max-w-[85%] rounded-2xl rounded-tr-sm bg-brick px-3.5 py-2.5 leading-relaxed text-paper-light shadow-[0_2px_0_rgb(62_58_53/0.25)]">
        {tag && (
          <span className="mb-1 inline-block rounded-full bg-paper-light/25 px-2 py-0.5 text-xs font-bold">
            {tag}
          </span>
        )}
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- 使用者剛選的本機照片（data URL），不經過圖片最佳化
          <img
            src={image}
            alt="上傳的餐點照片"
            className="mb-1.5 max-h-48 w-auto rounded-lg border-2 border-paper-light/40"
          />
        )}
        {children && (
          <p className="break-words whitespace-pre-wrap">{children}</p>
        )}
      </div>
    </div>
  );
}

/**
 * 每個選項的「值」：通常就是 label；同一題裡 label 重複時（例如兩個「少放調味」）
 * 改用「label（hint）」區分，避免點一個卻同時選中兩個，送出時也看得出是哪一個。
 */
function optionValues(options: { label: string; hint: string }[]) {
  const count = new Map<string, number>();
  for (const o of options) count.set(o.label, (count.get(o.label) ?? 0) + 1);
  return options.map((o) => ({
    o,
    value:
      (count.get(o.label) ?? 0) > 1 && o.hint
        ? `${o.label}（${o.hint}）`
        : o.label,
  }));
}

/**
 * 小主廚的追問：選項只是「快速回答」，可以不點、也可以複選（multi 題）；
 * 真正的回答用下方輸入框打字，兩者會一起送出。
 */
function QuestionCard({
  recognized,
  seen,
  onSeen,
  questions,
  answers,
  active,
  onToggle,
  onSkip,
  draft,
  onDraft,
  onSend,
  canSend,
}: {
  recognized: string;
  seen: string;
  onSeen: (v: string) => void;
  questions: DietitianQuestion[];
  answers: Record<number, string[]>;
  active: boolean;
  onToggle: (i: number, v: string, multi: boolean) => void;
  onSkip: () => void;
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  canSend: boolean;
}) {
  return (
    <div className="space-y-3">
      {/* 照片辨識結果：使用者可以直接修正，第二輪會用修正後的內容 */}
      {recognized && (
        <label className="block rounded-xl bg-mustard/15 px-3 py-2">
          <span className="mb-1 block text-sm font-bold text-ink">
            📷 我從照片看到的是：
          </span>
          {active ? (
            <textarea
              value={seen}
              onChange={(e) =>
                onSeen(e.target.value.slice(0, RECOGNIZED_MAX_CHARS))
              }
              rows={2}
              className="field-sizing-content w-full resize-none rounded-lg border-2 border-ink/20 bg-white/80 px-2.5 py-1.5 text-sm leading-relaxed text-ink outline-none focus:border-ink/60"
            />
          ) : (
            <span className="block text-sm text-ink">{seen || recognized}</span>
          )}
          {active && (
            <span className="mt-1 block text-xs text-ink-soft">
              看錯了可以直接修改喔～
            </span>
          )}
        </label>
      )}
      {questions.map((q, i) => (
        <fieldset key={q.question} disabled={!active}>
          <legend className="mb-1.5 font-bold text-ink">
            <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sea text-xs text-white">
              {i + 1}
            </span>
            {q.question}
            {q.multi && (
              <span className="ml-1.5 text-xs font-normal text-ink-soft">
                （可複選）
              </span>
            )}
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {optionValues([...q.options, { label: UNSURE, hint: "" }]).map(
              ({ o, value }, k) => {
                const on = answers[i]?.includes(value) ?? false;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onToggle(i, value, q.multi)}
                    className={`flex flex-col items-start rounded-2xl border-2 px-3 py-1.5 text-left transition disabled:cursor-default ${o.hint ? "min-w-28" : ""} ${
                      on
                        ? "border-ink bg-sea text-white shadow-[0_2px_0_#3e3a35]"
                        : "border-ink/25 bg-[#fffaf0] text-ink enabled:hover:border-ink/60"
                    } ${!active && !on ? "opacity-50" : ""}`}
                  >
                    <span className="text-sm font-bold">{o.label}</span>
                    {o.hint && (
                      <span
                        className={`text-xs leading-snug ${on ? "text-white/85" : "text-ink-soft"}`}
                      >
                        {o.hint}
                      </span>
                    )}
                  </button>
                );
              },
            )}
          </div>
          {/* 問「有沒有吃這些類別」時，提醒在下面補充份量 */}
          {q.kind === "combo" && (
            <p className="mt-1.5 text-xs text-sea">
              👉 有的話，記得在下面補充一下吃了多少喔！
            </p>
          )}
        </fieldset>
      ))}
      {active && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) onSend();
          }}
          className="border-t border-dashed border-ink/15 pt-3"
        >
          {/* 打字回答：選項只是快速回答，可以不點、直接在這裡用自己的話回答 */}
          <label
            className="mb-1.5 block text-sm font-bold text-ink"
            htmlFor="qa-note"
          >
            💬 份量、餐點內容跟調味方式寫得越完整，小主廚的分析越精確呦！
          </label>
          <div className="flex items-end gap-2 rounded-2xl border-2 border-ink/25 bg-white/80 py-1.5 pr-1.5 pl-3 transition focus-within:border-ink/60">
            <textarea
              id="qa-note"
              value={draft}
              onChange={(e) => onDraft(e.target.value.slice(0, NOTE_MAX_CHARS))}
              onKeyDown={(e) => {
                // Enter 送出、Shift+Enter 換行；中文輸入法選字中不送出
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  if (canSend) onSend();
                }
              }}
              rows={1}
              placeholder="例如：有加一顆蛋、青菜約半碗，湯只喝幾口"
              className="field-sizing-content max-h-32 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-base leading-relaxed text-ink outline-none placeholder:text-ink/35"
            />
            <button
              type="submit"
              disabled={!canSend}
              aria-label="送出回答"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sea text-lg font-black text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-ink/20"
            >
              ↑
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-soft">
              選項可以不點，直接打字回答也可以～
            </p>
            <button
              type="button"
              onClick={onSkip}
              className="rounded-full border-2 border-ink/25 bg-[#fffaf0] px-4 py-1.5 text-sm font-bold text-ink-soft hover:border-ink/60 hover:text-ink"
            >
              跳過，直接分析
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function PageTitle({
  hasKey,
  onOpenSettings,
}: {
  hasKey: boolean;
  onOpenSettings: () => void;
}) {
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
          <p className="text-xs font-bold tracking-[0.3em] text-ink-soft">
            MEAL CHECK
          </p>
          <h1 className="font-[family-name:var(--font-chiron)] text-3xl font-black text-brick [text-shadow:2px_2px_0_rgb(62_58_53/0.15)] sm:text-4xl">
            餐點健康快評
          </h1>
          <p className="mt-1 text-sm text-ink sm:text-base">
            說說今天吃了什麼，小主廚依國健署飲食指南幫你快速評分、給建議。
          </p>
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
        <h2
          id="settings-title"
          className="flex items-center gap-2 pr-10 font-display text-xl text-brick"
        >
          <span aria-hidden>⚙️</span>設定
        </h2>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-bold text-ink">OpenAI API 金鑰</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${hasKey ? "bg-leaf/20 text-leaf" : "bg-brick/15 text-brick"}`}
          >
            {hasKey ? `已設定（sk-…${apiKey.slice(-4)}）` : "尚未設定"}
          </span>
        </div>

        <label className="mt-3 block">
          <span className="mb-1.5 block text-sm text-ink-soft">
            {hasKey ? "要換一把新的金鑰，貼在這裡：" : "貼上你的 API 金鑰："}
          </span>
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
        {draft && !draftOk && (
          <p className="mt-1 text-xs text-brick">
            金鑰格式看起來不對，應該是 sk- 開頭的一長串文字。
          </p>
        )}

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
          <li>
            ・金鑰只存在你這台裝置的瀏覽器（localStorage），本站伺服器不會保存或記錄。
          </li>
          <li>
            ・每次分析時，金鑰會經由本站 API 轉送給 OpenAI，費用由你的 OpenAI
            帳戶支付。
          </li>
          <li>・在公用或別人的電腦上使用後，記得按「清除金鑰」。</li>
          <li>
            ・還沒有金鑰？到{" "}
            <a
              href="https://platform.openai.com/api-keys"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-sea underline underline-offset-2"
            >
              OpenAI 金鑰管理頁
            </a>{" "}
            建立一把，並在帳戶中設定付款方式。
          </li>
        </ul>
      </div>
    </div>
  );
}

const LEVEL_STYLE: Record<GroupLevel, string> = {
  足夠: "bg-leaf/20 text-leaf",
  偏少: "bg-mustard/30 text-[#9a6a10]",
  沒有: "bg-ink/10 text-ink-soft",
  偏多: "bg-brick/15 text-brick",
  不需要: "border border-dashed border-ink/25 text-ink-soft/80",
  加分: "bg-mustard/40 text-[#8a5a00]",
};

/** 標籤樣式：加分項沒吃時用溫和的黃色虛線（鼓勵，不是缺點） */
function levelStyle(group: string, level: GroupLevel) {
  if (level === "不需要" && (group === "乳品類" || group === "水果類"))
    return "border border-dashed border-mustard text-[#9a6a10]";
  return LEVEL_STYLE[level];
}

/** 標籤文字：加分項（乳品、水果）沒吃不評價，顯示「有會更棒！」；其他類別的「不需要」顯示「本餐不需」 */
function levelLabel(group: string, level: GroupLevel) {
  if (level === "加分") return "✨ 加分";
  if (level === "不需要")
    return group === "乳品類" || group === "水果類" ? "有會更棒！" : "本餐不需";
  return level;
}

function Feedback({
  result,
  usage,
}: {
  result: DietitianResponse;
  usage: { input_tokens: number; output_tokens: number };
}) {
  const { feedback: f, model, reference } = result;
  const cost = estimateCostUsd(model, usage.input_tokens, usage.output_tokens);
  const tone =
    f.verdict === "good"
      ? "#4c7f49"
      : f.verdict === "fair"
        ? "#c98a12"
        : "#b5452b";
  const R = 42;
  const C = 2 * Math.PI * R;

  return (
    <article className="pop-in rounded-2xl border-2 border-ink bg-[#fffaf0] px-4 py-5 shadow-[3px_4px_0_rgb(62_58_53/0.16)] sm:px-6">
      {f.is_food ? (
        <>
          {/* 分數＋總評 */}
          <div className="flex flex-wrap items-center gap-5">
            <div
              className="relative h-28 w-28 shrink-0"
              role="img"
              aria-label={`健康分數 ${f.score} 分`}
            >
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke="rgb(62 58 53 / 0.12)"
                  strokeWidth="9"
                />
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
                <span
                  className="font-[family-name:var(--font-chiron)] text-4xl leading-none font-black"
                  style={{ color: tone }}
                >
                  {f.score}
                </span>
                <span className="text-xs font-bold text-ink-soft">
                  / 100 分
                </span>
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <span
                className="inline-block rounded-full px-3 py-1 text-sm font-bold text-white"
                style={{ background: tone }}
              >
                {VERDICT_LABEL[f.verdict]}
              </span>
              <p className="mt-2 font-[family-name:var(--font-chiron)] text-xl leading-snug font-black text-ink sm:text-2xl">
                {f.headline}
              </p>
            </div>
          </div>

          {/* 六大類 */}
          <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">
            六大類食物檢查
          </h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {f.food_groups.map((g) => (
              <li
                key={g.group}
                className="flex items-start gap-2 rounded-xl border-2 border-dashed border-ink/15 bg-[#fffaf0] px-3 py-2"
              >
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${levelStyle(g.group, g.level)}`}
                >
                  {levelLabel(g.group, g.level)}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">
                    {g.group}
                  </span>
                  {g.note && (
                    <span className="block text-xs leading-relaxed text-ink-soft">
                      {g.note}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {f.good_points.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">
                做得好的地方
              </h3>
              <ul className="mt-2 space-y-1.5">
                {f.good_points.map((p) => (
                  <li key={p} className="flex gap-2 text-ink">
                    <span
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-leaf text-[11px] text-white"
                      aria-hidden
                    >
                      ✓
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-6 text-sm font-bold tracking-widest text-ink">
            小主廚的小建議
          </h3>
          <ol className="mt-2 space-y-2">
            {f.suggestions.map((s, i) => (
              <li
                key={s}
                className="flex gap-2.5 rounded-xl bg-mustard/15 px-3 py-2.5 text-ink"
              >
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
          <Image
            src="/images/mascot-face-surprised.png"
            alt=""
            width={64}
            height={56}
            className="h-14 w-auto"
          />
          <p className="font-bold text-ink">
            {f.headline ||
              "看起來這段內容不是在描述餐點喔，請寫下你吃了哪些食物。"}
          </p>
        </div>
      )}

      {/* 參考來源與醫療提醒：每次回饋都固定附上 */}
      <footer className="mt-7 rounded-xl border-2 border-ink/20 bg-paper/50 px-4 py-3.5 text-xs leading-relaxed text-ink-soft">
        <p className="font-bold text-ink">📚 參考來源</p>
        <ul className="mt-1 space-y-0.5">
          {reference.sources.map((s) => (
            <li key={s.url}>
              ・{s.publisher}〈
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="text-sea underline underline-offset-2"
              >
                {s.title}
              </a>
              〉
            </li>
          ))}
        </ul>
        <p className="mt-2.5 font-bold text-ink">⚠️ 溫馨提醒</p>
        <p className="mt-1">{reference.disclaimer}</p>
        <p className="mt-2.5 border-t border-dashed border-ink/20 pt-2 text-[11px]">
          本次使用 {model}（含追問合計）・輸入{" "}
          {usage.input_tokens.toLocaleString()} + 輸出{" "}
          {usage.output_tokens.toLocaleString()} tokens・約 US$
          {cost.toFixed(5)}（依 OpenAI 官方定價估算，實際以 OpenAI 帳單為準）
        </p>
      </footer>
    </article>
  );
}
