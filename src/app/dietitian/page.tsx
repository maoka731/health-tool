import type { Metadata } from "next";
import DietitianDesk from "./DietitianDesk";

export const metadata: Metadata = {
  title: "AI 營養師｜健康列車",
  description: "描述今天吃了什麼，AI 營養師依國健署每日飲食指南幫你打分數、檢查六大類食物並給出改善建議。",
};

export default function DietitianPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <DietitianDesk />
    </div>
  );
}
