import { gateLevelNames } from "./gate-names";
import { towerLevelNames, pinLevelNames } from "./pin-tower-names";
import { drillLevelNames } from "./drill-names";
import { screwLevelNames } from "./screw-names";

export function stageId(key: string, number: number) {
  return key + String(number).padStart(2, "0");
}
export const chapters = [
  "基本操作",
  "分岐と選択",
  "組み合わせ",
  "先読み",
  "最終試練",
];
export const games = [
  {
    key: "G",
    name: "数字ゲート",
    en: "GATE RUN",
    tag: "ランアクション",
    color: "#ffb041",
    levels: ["隊列を増やせ", "分岐工場", "狭い搬送路", ...gateLevelNames],
    help: "左右にドラッグして隊列を操作",
  },
  {
    key: "P",
    name: "ピン抜き",
    en: "BRASS RESCUE",
    tag: "救出パズル",
    color: "#77ccdf",
    levels: ["溶岩の通路", "二つの流路", "二連冷却槽", ...pinLevelNames],
    help: "ピンをタップして流路を開く",
  },
  {
    key: "D",
    name: "採掘ドリル",
    en: "ORE HAUL",
    tag: "採掘アクション",
    color: "#e4bd60",
    levels: ["銅の採掘場", "外周鉱脈", "深部の結晶", ...drillLevelNames],
    help: "ドラッグで採掘車を動かす",
  },
  {
    key: "T",
    name: "数字の塔",
    en: "SUMMIT KEEP",
    tag: "経路パズル",
    color: "#b4a3ec",
    levels: ["石段の分岐", "頂上への計算", "合流する橋", ...towerLevelNames],
    help: "橋でつながった部屋をタップ",
  },
  {
    key: "S",
    name: "ネジ外し",
    en: "LOOSE FIT",
    tag: "機構パズル",
    color: "#e69e81",
    levels: ["片持ちの板", "重なる板", "再固定の工房", ...screwLevelNames],
    help: "ネジを選び、空いた穴へ移す",
  },
];
