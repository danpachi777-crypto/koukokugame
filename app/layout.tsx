import "./style.css";
export const metadata = {
  title: "Pocket Foundry | 手のひらの遊技工房",
  description:
    "数字ゲート、ピン抜き、採掘ドリル、数字の塔、ネジ外し。指先で遊ぶ、5つのミニチュアゲーム。",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
