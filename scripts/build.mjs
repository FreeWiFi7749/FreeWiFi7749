// プロフィール README 用の SVG を作るスクリプト。
//   npm ci && node scripts/build.mjs   全部作る。GH_TOKEN があればコントリビューションも実データで作る
//   node scripts/build.mjs --sample    コントリビューションを見た目確認用のダミーデータで作る（コミットしない）
//   node scripts/build.mjs --empty     コントリビューションをデータなしの状態で作る
//
// 見た目は hanabi.jp（花火工房）に合わせる。字は DotGothic16（SIL OFL）、絵はサイトのドット絵（assets/parts）。
// README の画像は外のフォントも外の画像も読めないので、字は輪郭のパスに、絵は data URI にして SVG に埋め込む。
// 背景は透明。GitHub のダーク用とライト用を assets/dark と assets/light に 1 つずつ書き出し、README の <picture> で切り替える。
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const profile = JSON.parse(readFileSync(join(root, "profile.json"), "utf8"));

// ---------------------------------------------------------------- 色
const THEMES = {
  dark: {
    head: "#9198a1", name: "#ffce6b", ink: "#e6edf3",
    fw: { flash: "#fff6dc", gold: "#ffce6b", red: "#e05a47", blue: "#5b9bd5" },
    steam: "#c9d1d9",
    strand: ["#fff6dc", "#ffce6b", "#e8842c", "#c2410c"], none: "#3d444d",
  },
  light: {
    head: "#59636e", name: "#8a4b1c", ink: "#1f2328",
    fw: { flash: "#f59e0b", gold: "#d97706", red: "#dc2626", blue: "#2563eb" },
    steam: "#8c959f",
    strand: ["#9a3412", "#c2410c", "#ea580c", "#d97706"], none: "#d1d9e0",
  },
};

// ---------------------------------------------------------------- 中身
const INTRO = "Web サービスやツールを個人で作っています。";
const WORKS = [
  { key: "kumikey", name: "KumiKey", url: "https://kumikey.hanabi.jp", line: "キー配列を自分で組める、日本語フリックキーボード" },
  { key: "hushour", name: "hushour", url: "https://hushour.sh", line: "離れていても、相手の今日がホーム画面にそっと届く" },
  { key: "holoriba", name: "ほろりば", url: "https://holoriba.com", line: "好きが集まる、みんなのひろば" },
  { key: "kurage", name: "kurage.ink", url: "https://kurage.ink", line: "ふわり、記憶は漂う。" },
  { key: "oshi-fan", name: "oshi.fan", url: "https://oshi.fan", line: "新しい推しの、新しい見つけ方。" },
];
const STACK = "TypeScript・Python・Qwik・Tailwind CSS・Cloudflare Workers";
const LINKS = [
  { key: "site", text: "hanabi.jp" },
  { key: "x", text: "@ayumu_hanabi" },
  { key: "mail", text: "contact@hanabi.jp" },
];

// ---------------------------------------------------------------- 道具
const MAX_W = 340; // スマホの GitHub でも縮まずに収まる幅
const LINE = 24; // 16px の字の行の高さ
const f = (n, d = 2) => Number(n.toFixed(d));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// DotGothic16 は字の範囲ごとに分かれたファイルで入っているので、全部読んで字ごとに持っているものを使う
const fontDir = join(root, "node_modules/@fontsource/dotgothic16/files");
const fonts = readdirSync(fontDir)
  .filter((n) => n.endsWith("-400-normal.woff"))
  .map((n) => opentype.loadSync(join(fontDir, n)));
const glyphCache = new Map();
function glyph(ch) {
  if (!glyphCache.has(ch)) {
    const font = fonts.find((ft) => ft.charToGlyphIndex(ch) > 0);
    if (!font) throw new Error(`DotGothic16 にない字: ${ch}`);
    glyphCache.set(ch, { g: font.charToGlyph(ch), upm: font.unitsPerEm });
  }
  return glyphCache.get(ch);
}
function measure(str, size) {
  let w = 0;
  for (const ch of str) {
    const { g, upm } = glyph(ch);
    w += (g.advanceWidth / upm) * size;
  }
  return w;
}
// 字を輪郭のパスにする。y は字の並ぶ線（ベースライン）
function text(str, x, y, size, fill) {
  let cx = x;
  let d = "";
  for (const ch of str) {
    const { g, upm } = glyph(ch);
    d += g.getPath(cx, y, size).toPathData(2);
    cx += (g.advanceWidth / upm) * size;
  }
  return `<path d="${d}" fill="${fill}"/>`;
}
// 幅に収まるように折り返す。読点・句点・中黒・空白のあとで切れるならそこで切る。
// 切れないときも、小さい「っ」や句読点が行の頭に来ないようにする
const NO_HEAD = "、。，．・ー）」』っゃゅょぁぃぅぇぉッャュョァィゥェォ";
function wrap(str, size, maxW) {
  const lines = [];
  let rest = [...str];
  while (rest.length && measure(rest.join(""), size) > maxW) {
    let cut = 0;
    let w = 0;
    for (let i = 0; i < rest.length; i++) {
      w += measure(rest[i], size);
      if (w > maxW) break;
      cut = i + 1;
    }
    let at = -1;
    for (let i = cut; i >= Math.ceil(cut * 0.25); i--) if ("、。・ ".includes(rest[i - 1])) { at = i; break; }
    if (at < 0) {
      at = cut;
      while (at > 1 && NO_HEAD.includes(rest[at])) at--;
    }
    lines.push(rest.slice(0, at).join("").trimEnd());
    rest = rest.slice(at);
    while (rest[0] === " ") rest.shift();
  }
  if (rest.length) lines.push(rest.join(""));
  return lines;
}
function svg(w, h, label, body, style = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${h}" width="${Math.ceil(w)}" height="${h}" role="img" aria-label="${esc(label)}">
${style ? `<style>${style}</style>\n` : ""}${body}
</svg>
`;
}
// 文字だけのかたまり。lines は [文字, 色] の並び。top は上の余白
function textBlock(lines, label, { top = 0, size = 16 } = {}) {
  const w = Math.max(...lines.map(([s]) => measure(s, size)));
  let body = "";
  lines.forEach(([s, fill], i) => {
    body += text(s, 0, top + i * LINE + 18, size, fill);
  });
  return svg(Math.max(1, w), top + lines.length * LINE, label, body);
}
const png = (name) => `data:image/png;base64,${readFileSync(join(root, "assets/parts", `${name}.png`)).toString("base64")}`;
const pngSize = (name) => {
  const b = readFileSync(join(root, "assets/parts", `${name}.png`));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};
const STILL = "@media (prefers-reduced-motion:reduce){*{animation:none!important}}";

// ---------------------------------------------------------------- 名前：工房から花火が上がる
function hero(t) {
  const cx = 19, cy = 10;
  let px = `<rect class="fr" x="${cx}" y="31" width="1" height="2" fill="${t.fw.gold}"/>`;
  px += `<rect class="ff" x="${cx - 1}" y="${cy - 1}" width="3" height="3" fill="${t.fw.flash}"/>`;
  [2, 4, 6].forEach((r, ring) => {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = cx + Math.round(Math.cos(a) * r);
      const y = cy + Math.round(Math.sin(a) * r);
      const col = ring === 0 ? t.fw.gold : k % 2 === 0 ? t.fw.red : ring === 1 ? t.fw.gold : t.fw.blue;
      px += `<rect class="f${ring}" x="${x}" y="${y}" width="1" height="1" fill="${col}"/>`;
    }
  });
  px += `<image href="${png("shop")}" x="13" y="33" width="13" height="13"/>`;
  px += `<rect class="wn" x="18" y="40" width="2" height="2" fill="#ffce6b"/>`;
  const sub = "Ayumu Yoshie／ふりわい";
  const w = 90 + Math.max(measure("FreeWiFi", 32), measure(sub, 16));
  const body =
    `<g transform="scale(2)" shape-rendering="crispEdges" style="image-rendering:pixelated">${px}</g>` +
    text("FreeWiFi", 90, 56, 32, t.name) +
    text(sub, 90, 84, 16, t.head);
  const style = `
.fr{animation:fr 5s steps(1,end) infinite}
.ff,.f0,.f1,.f2{opacity:0}
.ff{animation:ff 5s steps(1,end) infinite}.f0{animation:f0 5s steps(1,end) infinite}.f1{animation:f1 5s steps(1,end) infinite}.f2{animation:f2 5s steps(1,end) infinite}
.wn{animation:wn 1.6s steps(1,end) infinite}
@keyframes fr{0%{transform:translateY(0)}4%{transform:translateY(-4px)}8%{transform:translateY(-8px)}12%{transform:translateY(-13px)}16%{transform:translateY(-18px)}19%{transform:translateY(-21px);opacity:1}20%,100%{opacity:0;transform:translateY(-21px)}}
@keyframes ff{0%,19%{opacity:0}20%{opacity:1}24%,100%{opacity:0}}
@keyframes f0{0%,21%{opacity:0}22%{opacity:1}46%,100%{opacity:0}}
@keyframes f1{0%,23%{opacity:0}24%{opacity:1}56%{opacity:.5}62%,100%{opacity:0}}
@keyframes f2{0%,25%{opacity:0;transform:translateY(0)}26%{opacity:1}52%{opacity:1;transform:translateY(1px)}64%{opacity:.5;transform:translateY(2px)}70%,100%{opacity:0;transform:translateY(3px)}}
@keyframes wn{0%{opacity:1}50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.fr{opacity:0}.f0,.f1,.f2{opacity:1}}`;
  return svg(w, 92, `${profile.handle} — ${profile.name}／ふりわい`, body, style);
}

// ---------------------------------------------------------------- 作業台：サイトと同じ並び
function bench() {
  const S = 2;
  const items = [
    ["holoriba", 66, -74, ""],
    ["kurage", 105, -61, "sw"],
    ["kumikey", 5, -28, ""],
    ["hushour", 49, -27, "bb"],
    ["oshi-fan", 133, -16, "bb2"],
  ];
  let px = `<image href="${png("bench")}" x="0" y="74" width="164" height="36"/>`;
  for (const [k, x, y, cls] of items) {
    const { w, h } = pngSize(k);
    px += `<image${cls ? ` class="${cls}"` : ""} href="${png(k)}" x="${x}" y="${74 + y}" width="${w}" height="${h}"/>`;
  }
  const style = `
image{image-rendering:pixelated}
.sw{transform-box:fill-box;transform-origin:50% 0;animation:sw 2.8s ease-in-out infinite alternate}
.bb{animation:bb 3s steps(1,end) infinite}.bb2{animation:bb 3s 1.5s steps(1,end) infinite}
@keyframes sw{0%{transform:rotate(-2deg)}100%{transform:rotate(2deg)}}
@keyframes bb{0%,80%{transform:translateY(0)}84%{transform:translateY(-2px)}88%,100%{transform:translateY(0)}}
${STILL}`;
  return svg(169 * S, 110 * S, `作業台に並ぶ ${WORKS.map((w) => w.name).join("・")}`,
    `<g transform="scale(${S})">${px}</g>`, style);
}

// ---------------------------------------------------------------- 棚：ノートPCとコーヒー
function shelf(t) {
  const S = 2;
  let px = `<image href="${png("shelf")}" x="0" y="0" width="73" height="28"/>`;
  for (const [x, y, d] of [[57, 13, 0], [59, 12, 0.5], [58, 11, 1], [60, 10, 1.5], [58, 9, 2]])
    px += `<rect class="st" x="${x}" y="${y}" width="1" height="1" fill="${t.steam}" style="animation-delay:${d}s"/>`;
  const style = `
image{image-rendering:pixelated}
.st{opacity:0;animation:st 2.5s steps(1,end) infinite}
@keyframes st{0%{opacity:0;transform:translateY(0)}10%{opacity:.9}50%{opacity:.6;transform:translateY(-2px)}80%,100%{opacity:0;transform:translateY(-3px)}}
${STILL}`;
  return svg(73 * S, 28 * S, "棚のノートパソコンとコーヒー",
    `<g transform="scale(${S})" shape-rendering="crispEdges">${px}</g>`, style);
}

// ---------------------------------------------------------------- コントリビューション：1日に1本の枝垂れ花火
function contrib(t, days) {
  const S = 2;
  const n = days ? days.length : 365;
  const H = 50;
  const rand = rng(3);
  let lines = "";
  let embers = "";
  const counts = days ? days.map((d) => d.count) : new Array(n).fill(0);
  const nz = counts.filter((c) => c > 0).sort((a, b) => a - b);
  const p90 = nz.length ? nz[Math.floor(nz.length * 0.9)] : 1;
  counts.forEach((c, i) => {
    const u = (i - (n - 1) / 2) / ((n - 1) / 2);
    const y0 = Math.round(1 + 5 * (1 - u * u)); // 上を少したわませる
    if (!c) {
      lines += `<rect x="${i}" y="${y0}" width="1" height="1" fill="${t.none}"/>`;
      return;
    }
    // 1日に1本。多い日ほど長く垂れる。粒の間は下へ行くほど広がり、列ごとに始まりをずらして横にそろわないようにする
    const dots = 1 + Math.round(11 * Math.min(1, Math.sqrt(c / p90)));
    const gap = 2 + rand() * 0.8;
    let y = y0 + Math.floor(rand() * 2);
    let d = "";
    let last = y;
    for (let k = 0; k < dots; k++) {
      const yy = Math.round(y);
      d += `M${i} ${yy}h1v1h-1z`;
      last = yy;
      y += gap + k * 0.18;
    }
    lines += `<path class="cw" d="${d}" style="animation-delay:${f((-i / n) * 4)}s"/>`;
    if (i % 4 === 0)
      embers += `<rect class="ce" x="${i}" y="${last + 3}" width="1" height="1" style="animation-delay:${f((i * 0.37) % 5)}s"/>`;
  });
  const [c0, c1, c2, c3] = t.strand;
  const style = `
.cw{fill:url(#g)}
.cw{animation:cw 4s ease-in-out infinite}
@keyframes cw{0%,100%{opacity:1}50%{opacity:.6}}
.ce{fill:${c3};opacity:0;animation:ce 5s steps(1,end) infinite}
@keyframes ce{0%,70%{opacity:0;transform:translateY(0)}72%{opacity:1;transform:translateY(0)}80%{opacity:1;transform:translateY(3px)}88%{opacity:.6;transform:translateY(6px)}92%,100%{opacity:0;transform:translateY(8px)}}
${STILL}`;
  const body =
    `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="44">` +
    `<stop offset="0" stop-color="${c0}"/><stop offset=".25" stop-color="${c1}"/><stop offset=".6" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient></defs>` +
    `<g transform="scale(${S})" shape-rendering="crispEdges">${lines}${embers}</g>`;
  const total = counts.reduce((a, b) => a + b, 0);
  const label = days ? `この1年のコントリビューション ${total} を1日に1本の花火で描いたもの` : "この1年のコントリビューション";
  return { svg: svg(n * S, H * S, label, body, style), total };
}

// ---------------------------------------------------------------- データ
async function fetchDays(token) {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-readme" },
    body: JSON.stringify({ query, variables: { login: profile.login } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  return json.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }));
}

function sampleDays() {
  const rand = rng(1);
  const days = [];
  const end = new Date();
  for (let i = 370; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    const wd = d.getUTCDay();
    const base = wd === 0 || wd === 6 ? 12 : 26;
    days.push({ date: d.toISOString().slice(0, 10), count: rand() < 0.08 ? 0 : Math.floor(base * (0.3 + rand() * 1.4) + (rand() < 0.04 ? 60 + rand() * 60 : 0)) });
  }
  return days;
}

// ---------------------------------------------------------------- 書き出し
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
let days;
let contribMode = "skip";
if (process.argv.includes("--sample")) { days = sampleDays(); contribMode = "write"; }
else if (process.argv.includes("--empty")) { days = null; contribMode = "write"; }
else if (token) { days = await fetchDays(token); contribMode = "write"; }
else console.log("GH_TOKEN がないのでコントリビューションは作り直していません");

for (const [mode, t] of Object.entries(THEMES)) {
  const dir = join(root, "assets", mode);
  mkdirSync(dir, { recursive: true });
  const write = (name, body) => {
    writeFileSync(join(dir, name), body);
    console.log(`assets/${mode}/${name}  ${(body.length / 1024).toFixed(1)} KB`);
  };
  write("hero.svg", hero(t));
  write("intro.svg", textBlock(wrap(INTRO, 16, MAX_W).map((s) => [s, t.ink]), INTRO));
  write("head-works.svg", textBlock([["つくったもの", t.head]], "つくったもの", { top: 12 }));
  write("bench.svg", bench());
  for (const w of WORKS) {
    const lines = [[w.name, t.name], ...wrap(w.line, 16, MAX_W).map((s) => [s, t.ink])];
    write(`work-${w.key}.svg`, textBlock(lines, `${w.name} — ${w.line}`));
  }
  write("head-stack.svg", textBlock([["つかうもの", t.head]], "つかうもの", { top: 12 }));
  write("shelf.svg", shelf(t));
  write("stack.svg", textBlock(wrap(STACK, 16, MAX_W).map((s) => [s, t.ink]), STACK));
  write("head-contrib.svg", textBlock([["コントリビューション", t.head]], "コントリビューション", { top: 12 }));
  if (contribMode === "write") {
    const c = contrib(t, days);
    write("contrib.svg", c.svg);
    const lines = days ? [[`この1年で ${c.total.toLocaleString("en-US")}`, t.ink], ["1日に1本", t.head]] : [["この1年", t.ink], ["1日に1本", t.head]];
    write("contrib-count.svg", textBlock(lines, days ? `この1年で ${c.total} コントリビューション、1日に1本` : "この1年のコントリビューション"));
  }
  write("head-links.svg", textBlock([["リンク", t.head]], "リンク", { top: 12 }));
  for (const l of LINKS) write(`link-${l.key}.svg`, textBlock([[l.text, t.ink]], l.text));
}
