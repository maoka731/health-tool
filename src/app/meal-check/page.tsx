import type { Metadata } from "next";
import MealCheckDesk from "./MealCheckDesk";

export const metadata: Metadata = {
  title: "餐點健康快評｜健康列車",
  description: "跟小主廚說說今天吃了什麼，依國健署每日飲食指南快速評分、檢查六大類食物並給出改善建議。",
};

export default function MealCheckPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <MealCheckDesk />
    </div>
  );
}
