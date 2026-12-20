import { CLIENT_ID, FOLDER } from "./config.js";

const $ = id => document.getElementById(id);
const demo = new URLSearchParams(location.search).has("demo");
const audio = $("audio");
let calls = [], kind = "call", current = null, view = "audio", token = null, audioUrl = null;

const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const clock = s => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), pad = n => String(n).padStart(2, "0");
  return (h ? h + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
};
const fmt = (ms, o) => new Date(ms).toLocaleString(undefined, o);
const kindOf = c => c.kind || "call";
const who = c => c.name || c.number || (kindOf(c) === "meeting" ? c.title || "Meeting" : "Unknown caller");
const when = c => fmt(c.start, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const total = () => Number.isFinite(audio.duration) ? audio.duration : current?.seconds || 0;

/* ---------- Google Drive ---------- */

async function drive(path, params) {
  const r = await fetch("https://www.googleapis.com/drive/v3/" + path + "?" + new URLSearchParams(params),
    { headers: { Authorization: "Bearer " + token } });
  if (r.status === 401) { signedOut("Your sign-in expired. Sign in again to continue."); throw new Error("signed out"); }
  if (!r.ok) throw new Error("Google Drive error " + r.status);
  return r;
}

async function listFiles(q) {
  const files = [];
  let pageToken;
  do {
    const p = { q, pageSize: 1000, fields: "nextPageToken,files(id,name)", orderBy: "name desc" };
    if (pageToken) p.pageToken = pageToken;
    const page = await (await drive("files", p)).json();
    files.push(...page.files);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

const FOLDERS = "mimeType='application/vnd.google-apps.folder' and trashed=false";

async function loadDrive() {
  const [main] = await listFiles(`name='${FOLDER}' and ${FOLDERS}`);
  if (!main) return [];
  const [meetings] = await listFiles(`name='Meetings' and '${main.id}' in parents and ${FOLDERS}`);
  return (await Promise.all([main, meetings].filter(Boolean).map(loadFolder))).flat();
}

async function loadFolder(folder) {
  const files = await listFiles(`'${folder.id}' in parents and trashed=false`);
  const sound = new Map(files.filter(f => f.name.endsWith(".m4a")).map(f => [f.name.slice(0, -4), f.id]));
  const details = files.filter(f => f.name.endsWith(".json"));
  const out = [];
  const worker = async () => {
    for (let f; (f = details.shift());) {
      const c = await (await drive("files/" + f.id, { alt: "media" })).json();
      c.file = sound.get(f.name.slice(0, -5));
      out.push(c);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

function signIn() {
  if (!CLIENT_ID) return say("Google sign-in isn't set up yet.");
  if (!window.google) return say("Google sign-in couldn't load. Check your connection and reload.");
  google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: "https://www.googleapis.com/auth/drive.file",
    callback: r => { if (r.access_token) { token = r.access_token; start(); } else say("Sign-in was cancelled."); },
    error_callback: () => say("Sign-in was cancelled."),
  }).requestAccessToken({ prompt: "" });
}
const say = t => { $("message").textContent = t; };

function signedOut(text) {
  token = null; calls = []; current = null;
  audio.pause(); audio.removeAttribute("src");
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = null;
  $("list").replaceChildren(); $("view").replaceChildren();
  $("main").hidden = $("account").hidden = true;
  $("welcome").hidden = false; $("signin").hidden = false;
  if (text) say(text);
}

async function start() {
  say("Loading your recordings…"); $("signin").hidden = true;
  try {
    calls = (demo ? await (await import("./demo.js")).demoCalls() : await loadDrive()).sort((a, b) => b.start - a.start);
  } catch (e) {
    if (token || demo) { say("Couldn't load your recordings. " + e.message); $("signin").hidden = false; }
    return;
  }
  if (!calls.length) return say("Nothing backed up yet. Your phone uploads calls and meetings each night.");
  $("welcome").hidden = true; $("main").hidden = false; $("account").hidden = demo;
  show(calls.some(c => kindOf(c) === kind) ? kind : kindOf(calls[0]));
}

/** Switches between phone calls and meetings. */
function show(k) {
  kind = k;
  document.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === k));
  audio.pause(); audio.removeAttribute("src"); audio.load();
  current = null;
  $("main").classList.remove("open");
  drawList();
  const first = calls.find(c => kindOf(c) === k);
  $("call").hidden = !first;
  if (first && matchMedia("(min-width: 761px)").matches) open(first);
}

/* ---------- List ---------- */

function drawList() {
  const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = $("list");
  list.replaceChildren();
  let month = null;
  for (const c of calls) {
    if (kindOf(c) !== kind) continue;
    const lines = (c.transcript || []).map(l => l.text);
    const hay = [who(c), c.number, c.title, when(c), c.summary, ...lines].join("\n").toLowerCase();
    if (!words.every(w => hay.includes(w))) continue;
    const m = fmt(c.start, { month: "long", year: "numeric" });
    if (m !== month) list.append(el("h3", month = m));
    const b = el("button");
    const row = el("span");
    row.append(el("i", (kindOf(c) === "meeting" ? "" : (c.direction === "out" ? "Outgoing" : c.direction === "in" ? "Incoming" : "Call") + " · ") + when(c)), el("i", clock(c.seconds)));
    row.querySelectorAll("i").forEach(i => { i.style.fontStyle = "normal"; });
    b.append(el("strong", who(c)), row);
    const hit = words.length && [c.summary || "", ...lines].find(t => words.some(w => t.toLowerCase().includes(w)));
    if (hit) b.append(el("small", hit));
    b.setAttribute("aria-current", c === current);
    b.onclick = () => open(c);
    list.append(b);
  }
  if (!list.children.length) list.append(el("p", words.length ? "Nothing matches your search." : kind === "meeting" ? "No meetings yet." : "No calls yet."));
}

/* ---------- One call ---------- */

async function open(c) {
  current = c;
  audio.pause(); audio.removeAttribute("src"); audio.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = null;
  $("main").classList.add("open");
  $("who").textContent = who(c);
  $("when").textContent = [fmt(c.start, { dateStyle: "long", timeStyle: "short" }), c.name && c.number].filter(Boolean).join(" · ");
  $("play").disabled = $("download").disabled = true;
  drawList(); drawView(); tick();
  try {
    if (!c.blob) {
      if (!c.file) throw new Error("The audio file isn't in Drive.");
      c.blob = await (await drive("files/" + c.file, { alt: "media" })).blob();
    }
    if (current !== c) return;
    audio.src = audioUrl = URL.createObjectURL(c.blob);
    audio.playbackRate = speeds[speed];
    $("play").disabled = $("download").disabled = false;
  } catch (e) {
    if (current === c) $("when").textContent += " · " + e.message;
  }
}

function drawView() {
  document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === view));
  const box = $("view");
  box.replaceChildren();
  if (!current) return;
  if (view === "audio") {
    const cv = el("canvas");
    cv.onclick = e => seek(total() * e.offsetX / cv.clientWidth);
    box.append(cv);
    drawWave();
  } else if (view === "transcript") {
    for (const l of current.transcript || []) {
      const b = el("button", null, "line");
      b.append(el("time", clock(l.t)), el("span", l.text));
      b.onclick = () => seek(l.t);
      box.append(b);
    }
    if (!box.children.length) box.append(el("p", "No transcript yet."));
  } else box.append(el("p", current.summary || "No summary yet."));
}

function drawWave() {
  const cv = $("view").querySelector("canvas");
  if (!cv) return;
  const r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * r; cv.height = h * r;
  const g = cv.getContext("2d"), src = current.levels || [], n = Math.max(1, Math.floor(w / 7));
  g.scale(r, r); g.lineWidth = 3; g.lineCap = "round";
  const at = total() ? audio.currentTime / total() : 0;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * src.length / n), b = Math.max(a + 1, Math.floor((i + 1) * src.length / n));
    const v = Math.max(0, ...src.slice(a, b)) / 100 * Math.min(h * 0.7, 320) / 2 + 1;
    g.strokeStyle = i / n < at ? "#a9c4f5" : "#85888e";
    g.beginPath(); g.moveTo(i * 7 + 3, h / 2 - v); g.lineTo(i * 7 + 3, h / 2 + v); g.stroke();
  }
}

function tick() {
  const t = audio.currentTime || 0, d = total();
  $("seek").max = d || 1; $("seek").value = t;
  $("now").textContent = clock(t); $("left").textContent = "-" + clock(d - t);
  $("play").textContent = audio.paused ? "▶" : "❚❚";
  $("play").setAttribute("aria-label", audio.paused ? "Play" : "Pause");
  if (view === "audio") drawWave();
  if (view === "transcript" && current?.transcript) {
    const i = current.transcript.findLastIndex(l => l.t <= t + 0.05);
    $("view").querySelectorAll(".line").forEach((b, k) => b.classList.toggle("on", k === i));
  }
}

const seek = t => { if (audio.src) { audio.currentTime = Math.min(Math.max(0, t), total()); tick(); } };
const speeds = [1, 1.25, 1.5, 2, 0.75];
let speed = 0;

for (const e of ["timeupdate", "play", "pause", "loadedmetadata", "ended"]) audio.addEventListener(e, tick);
new ResizeObserver(drawWave).observe($("view"));
$("play").onclick = () => audio.paused ? audio.play() : audio.pause();
$("rew").onclick = () => seek(audio.currentTime - 5);
$("fwd").onclick = () => seek(audio.currentTime + 10);
$("seek").oninput = e => seek(+e.target.value);
$("speed").onclick = () => {
  speed = (speed + 1) % speeds.length;
  audio.playbackRate = speeds[speed];
  $("speed").textContent = speeds[speed] + "×";
};
$("download").onclick = () => {
  const a = el("a");
  a.href = audioUrl; a.download = current.id + (current.blob.type.includes("wav") ? ".wav" : ".m4a"); a.click();
};
$("back").onclick = () => { audio.pause(); $("main").classList.remove("open"); };
$("search").oninput = drawList;
$("signin").onclick = signIn;
// Only forgets the token here: revoking it would also disconnect the phone's nightly backup.
$("account").onclick = () => signedOut("You're signed out.");
document.querySelectorAll("[data-kind]").forEach(b => { b.onclick = () => show(b.dataset.kind); });
document.querySelectorAll("[data-view]").forEach(b => { b.onclick = () => { view = b.dataset.view; drawView(); tick(); }; });

$("welcome").hidden = false;
if (demo) start();
else {
  const s = el("script");
  s.src = "https://accounts.google.com/gsi/client"; s.async = true;
  document.head.append(s);
}
