"use client";
import { useEffect, useRef, useState } from "react";
import { games, stageId, chapters } from "../game/catalog";
import { mute, quiet, sound, unlock } from "../game/sound";
import type { End, Scene, Panel } from "../game/api";

function read(k: string) {
  try {
    return localStorage.getItem("foundry:" + k);
  } catch {
    return null;
  }
}
function save(k: string, v: string) {
  try {
    localStorage.setItem("foundry:" + k, v);
  } catch {}
}
function Brand() {
  return (
    <span className="brand">
      <i aria-hidden="true">▥</i> POCKET FOUNDRY
    </span>
  );
}
function Game({ id, go }: { id: string; go: (s: string) => void }) {
  const game = games.find((g) => g.key === id[0])!,
    index = Number(id.slice(1)) - 1;
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<Scene | null>(null),
    mode = useRef("loading"),
    frame = useRef(0);
  const [phase, phaseSet] = useState("loading"),
    [stats, stat] = useState(""),
    [tip, hint] = useState(""),
    [result, end] = useState<End | null>(null),
    [buttons, actions] = useState<Parameters<Panel["actions"]>[0]>([]),
    [silent, setSilent] = useState(false);
  const change = (s: string) => {
    mode.current = s;
    phaseSet(s);
  };
  const restart = () => {
    if (!scene.current) return;
    unlock();
    scene.current.cancel();
    end(null);
    change("ready");
    scene.current.reset();
    scene.current.draw(0);
  };
  useEffect(() => {
    let dead = false,
      last = 0,
      acc = 0;
    const box = host.current!;
    let times: number[] = [],
      elapsed = 0;
    const perf = {
      samples: times,
      events: [] as { t: number; kind: string }[],
      stage: id,
    };
    Object.assign(window, { foundryPerf: perf });
    const ui: Panel = {
      stat,
      hint,
      actions,
      start: () => {
        if (mode.current === "ready") {
          unlock();
          change("play");
        }
      },
      sound: (k) => {
        sound(k);
        perf.events.push({ t: elapsed, kind: k });
      },
      end: (r) => {
        if (dead || mode.current === "result") return;
        end(r);
        change("result");
        scene.current?.cancel();
        sound(r.win ? "win" : "impact");
        if (r.win) {
          const prev = read(id);
          const best =
            prev === null
              ? r.score
              : id[0] === "S"
                ? Math.min(+prev, r.score)
                : Math.max(+prev, r.score);
          save(id, String(best));
        }
      },
    };
    function pause() {
      scene.current?.cancel();
      if (mode.current === "play") {
        change("paused");
        quiet();
      }
      last = 0;
      acc = 0;
    }
    function vis() {
      if (document.hidden) pause();
    }
    function loop(now: number) {
      if (dead) return;
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (mode.current === "play") {
        if (dt > 0) {
          times.push(dt * 1000);
          scene.current?.quality?.(dt);
        }
        acc += Math.min(dt, 0.25);
        while (acc >= 1 / 60 && mode.current === "play") {
          scene.current!.step(1 / 60);
          elapsed += 1 / 60;
          acc -= 1 / 60;
        }
        scene.current?.draw(acc * 60);
      } else if (mode.current === "ready") {
        scene.current?.draw(0);
      }
      frame.current = requestAnimationFrame(loop);
    }
    const m = read("mute") === "yes";
    mute(m);
    setSilent(m);
    async function init() {
      try {
        const mod =
          id[0] === "G"
            ? await import("../game/gate")
            : id[0] === "D"
              ? await import("../game/drill")
              : await import("../game/puzzles");
        if (dead) return;
        const s = await mod.mount(box, id, ui);
        if (dead) {
          s.dispose();
          return;
        }
        scene.current = s;
        change("ready");
        s.reset();
        s.draw(0);
        frame.current = requestAnimationFrame(loop);
      } catch (e) {
        if (!dead) {
          change("error");
          hint(String(e));
        }
      }
    }
    void init();
    window.addEventListener("blur", pause);
    box.addEventListener("pointercancel", pause);
    document.addEventListener("visibilitychange", vis);
    return () => {
      dead = true;
      cancelAnimationFrame(frame.current);
      scene.current?.dispose();
      scene.current = null;
      quiet();
      window.removeEventListener("blur", pause);
      box.removeEventListener("pointercancel", pause);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [id]);
  return (
    <main className="cabinet">
      <header className="gameBar">
        <button onClick={() => go(game.key)}>‹ 面選択</button>
        <Brand />
        <button
          aria-label="消音切替"
          onClick={() => {
            unlock();
            mute(!silent);
            setSilent(!silent);
            save("mute", !silent ? "yes" : "no");
          }}
        >
          {silent ? "音 OFF" : "音 ON"}
        </button>
      </header>
      <section className="machine">
        <div className="head">
          <div>
            <small>
              {game.en} / {id}
            </small>
            <h1>{game.name}</h1>
          </div>
          <b>
            {index + 1} / {game.levels.length}　{game.levels[index]}
          </b>
        </div>
        <div className="stat">{stats || "準備中"}</div>
        <div className="viewport">
          <div className="scene" ref={host} data-stage={id} />
          {(phase === "result" ||
            phase === "paused" ||
            phase === "loading" ||
            phase === "error") && (
            <div className="veil">
              <section className="dialog">
                {phase === "result" && result ? (
                  <>
                    <small>{id} / RESULT</small>
                    <h2>{result.win ? "クリア！" : "再挑戦"}</h2>
                    <p>{result.reason}</p>
                    {["G", "D", "S"].includes(game.key) && (
                      <strong>
                        {result.score}{" "}
                        {game.key === "G"
                          ? "機"
                          : game.key === "D"
                            ? "コイン"
                            : "手"}
                      </strong>
                    )}
                    <button className="accent" onClick={restart}>
                      もう一度遊ぶ
                    </button>
                    {result.win && index + 1 === game.levels.length && (
                      <button onClick={() => go(game.key)}>
                        最終面クリア · 面選択へ
                      </button>
                    )}
                    {result.win && index + 1 < game.levels.length && (
                      <button onClick={() => go(stageId(game.key, index + 2))}>
                        次の面へ
                      </button>
                    )}
                    {!result.win &&
                      game.key === "S" &&
                      buttons
                        .filter((b) => !b.disabled)
                        .map((b) => (
                          <button
                            key={b.label}
                            onClick={() => {
                              end(null);
                              change("play");
                              b.run();
                            }}
                          >
                            {b.label}
                          </button>
                        ))}
                  </>
                ) : phase === "paused" ? (
                  <>
                    <h2>一時停止</h2>
                    <button
                      className="accent"
                      onClick={() => {
                        unlock();
                        change("play");
                      }}
                    >
                      再開する
                    </button>
                  </>
                ) : phase === "error" ? (
                  <>
                    <h2>読み込みエラー</h2>
                    <p>{tip}</p>
                    <button onClick={() => location.reload()}>読み直す</button>
                  </>
                ) : (
                  <p>工房を準備中…</p>
                )}
              </section>
            </div>
          )}
        </div>
        <div className="tools">
          <p>{tip || game.help}</p>
          <div>
            {buttons.map((b, i) => (
              <button
                key={i}
                disabled={
                  b.disabled || phase === "paused" || phase === "result"
                }
                onClick={b.run}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
        <footer className="machineFoot">
          <button onClick={restart}>↻ 最初から</button>
          <button onClick={() => go("")}>ゲーム一覧</button>
        </footer>
      </section>
    </main>
  );
}
export default function Home() {
  const [route, setRoute] = useState(""),
    [init, ready] = useState(false);
  useEffect(() => {
    function sync() {
      const q = new URLSearchParams(location.search),
        v = q.get("stage") || q.get("game") || "";
      const game = games.find((g) => g.key === v[0]);
      const n = Number(v.slice(1));
      setRoute(
        game &&
          (v === game.key ||
            (n >= 1 && n <= game.levels.length && stageId(game.key, n) === v))
          ? v
          : "",
      );
      ready(true);
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  function go(s: string) {
    history.pushState(
      null,
      "",
      s
        ? "?" + (s.length === 1 ? "game" : "stage") + "=" + s
        : location.pathname,
    );
    setRoute(s);
    window.scrollTo(0, 0);
  }
  if (!init)
    return (
      <main className="load">
        <Brand />
      </main>
    );
  if (route.length === 3) return <Game key={route} id={route} go={go} />;
  const selected = games.find((g) => g.key === route);
  const cleared =
    selected?.levels.map(
      (_, i) => read(stageId(selected.key, i + 1)) !== null,
    ) ?? [];
  const upcoming = cleared.indexOf(false);
  return (
    <main className="lobby">
      <header className="mast">
        <Brand />
        <span>ミニチュア・アーケード</span>
      </header>
      {selected ? (
        <>
          <button className="back" onClick={() => go("")}>
            ‹ ゲーム一覧
          </button>
          <section className="stageIntro">
            <img
              src={"/covers/" + selected.key + ".jpg"}
              alt={selected.name + "のプレイ画面"}
            />
            <div>
              <small>{selected.en}</small>
              <h1>{selected.name}</h1>
              <p>{selected.help}</p>
              <p>
                {cleared.filter(Boolean).length} / {selected.levels.length}{" "}
                面クリア
              </p>
              {upcoming >= 0 && (
                <button
                  className="continue"
                  onClick={() => go(stageId(selected.key, upcoming + 1))}
                >
                  {upcoming === 0
                    ? "第1面を遊ぶ"
                    : "第" + (upcoming + 1) + "面から遊ぶ"}
                </button>
              )}
            </div>
          </section>
          {chapters.map((name, c) => (
            <details
              key={selected.key + c}
              open={c === Math.floor(Math.max(0, upcoming) / 6)}
              className="chapter"
            >
              <summary>
                <strong>
                  第{c + 1}章　{name}
                </strong>
                <span>
                  {c * 6 + 1}〜{c * 6 + 6}面　·　
                  {cleared.slice(c * 6, c * 6 + 6).filter(Boolean).length}/6
                </span>
              </summary>
              <div className="stages">
                {selected.levels.slice(c * 6, c * 6 + 6).map((l, j) => {
                  const i = c * 6 + j,
                    id = stageId(selected.key, i + 1),
                    best = read(id);
                  return (
                    <a
                      key={l}
                      href={"?stage=" + id}
                      onClick={(e) => {
                        e.preventDefault();
                        go(id);
                      }}
                    >
                      <small>{id}</small>
                      <strong>{l}</strong>
                      <span>
                        {best !== null
                          ? "クリア済" +
                            (["G", "D", "S"].includes(selected.key)
                              ? " · " +
                                best +
                                ({ G: "機", D: "コイン", S: "手" }[
                                  selected.key
                                ] || "")
                              : "")
                          : "プレイする"}
                      </span>
                    </a>
                  );
                })}
              </div>
            </details>
          ))}
        </>
      ) : (
        <>
          <div className="titleBlock">
            <div className="kicker">
              <i /> MINIATURE ARCADE
            </div>
            <h1>
              手のひらの<span>遊技工房</span>
            </h1>
            <p>5つのゲーム、各30面。全150ステージ。</p>
          </div>
          <div className="shelf">
            {games.map((g, i) => (
              <a
                className={"card c" + i}
                key={g.key}
                href={"?game=" + g.key}
                onClick={(e) => {
                  e.preventDefault();
                  go(g.key);
                }}
                style={{ "--ink": g.color } as React.CSSProperties}
              >
                <div className="cover">
                  <img
                    src={"/covers/" + g.key + ".jpg"}
                    alt={g.name + "のプレイ画面"}
                  />
                  <span>{g.tag}</span>
                </div>
                <div className="legend">
                  <div>
                    <small>{g.en}</small>
                    <h2>{g.name}</h2>
                  </div>
                  <b aria-label="面選択">▶</b>
                </div>
              </a>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
