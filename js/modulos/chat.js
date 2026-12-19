// =============================================================
//  BATE-PAPO da sala de reuniões (toda a equipe, histórico guardado)
//  Coleção: rooms/principal/messages
//  Recursos: aviso de mensagem nova (contador + som), imagens e arquivos,
//  reações com emoji e "salvar conversa na ata" de uma reunião.
// =============================================================
import {
  db, doc, addDoc, updateDoc, deleteDoc, collection, query, orderBy, limit, onSnapshot, serverTimestamp,
  arrayUnion, arrayRemove
} from "../firebase.js";
import {
  S, actions, changes, forms, $, esc, icon, toast, errH, uid, initials, toDate, fmtDay, todayStr, openForm,
  scheduleRender, uploadWithToast, removeStored, richText, fmtSize
} from "../core.js";

const MAX_MSGS = 300;
const REACTIONS = { like: "👍", heart: "❤️", laugh: "😂", party: "🎉", ok: "✅" };
const msgsRef = () => collection(db, "rooms", "principal", "messages");
const C = { firstLoad: true, lastCount: 0, renderedKey: "" };

// ---------- Leitura / não lidas ----------
const readKey = () => `mt-chat-read-${uid()}`;
const lastRead = () => { try { return Number(localStorage.getItem(readKey())) || 0; } catch (e) { return 0; } };
export function markChatRead() {
  const last = S.chat[S.chat.length - 1];
  const t = last ? (toDate(last.at)?.getTime() || Date.now()) : Date.now();
  if (t > lastRead()) { try { localStorage.setItem(readKey(), String(t)); } catch (e) {} }
}
export function unreadCount() {
  const lr = lastRead();
  return S.chat.filter((m) => m.authorUid !== uid() && (toDate(m.at)?.getTime() || 0) > lr).length;
}
const chatVisible = () => S.route.view === "reunioes" && document.visibilityState === "visible";

// ---------- Som curto de aviso ----------
let audioCtx;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(880, audioCtx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.26);
  } catch (e) { /* navegador sem áudio */ }
}

/** Ouvinte global (chamado no login): mantém S.chat e avisa mensagens novas. */
export function listenChat() {
  C.firstLoad = true;
  return onSnapshot(query(msgsRef(), orderBy("at", "desc"), limit(MAX_MSGS)), (s) => {
    const prevIds = new Set(S.chat.map((m) => m.id));
    S.chat = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })).reverse();
    if (!C.firstLoad) {
      const fresh = S.chat.filter((m) => !prevIds.has(m.id) && m.authorUid !== uid());
      if (fresh.length) {
        if (!chatVisible()) { beep(); toast(`💬 ${fresh[fresh.length - 1].authorName}: ${(fresh[fresh.length - 1].text || "enviou um arquivo").slice(0, 60)}`); }
        else beep();
      }
    }
    C.firstLoad = false;
    scheduleRender();
  }, errH);
}
document.addEventListener("visibilitychange", () => { if (chatVisible()) { markChatRead(); scheduleRender(); } });

// ---------- Interface ----------
export function chatShell() {
  return `
  <section class="card chat-card">
    <div class="chat-head">
      <div><h3>${icon("msg", 16)} Bate-papo</h3><span class="muted small">Toda a equipe · fica guardado</span></div>
      <button class="btn sm ghost" data-action="chat-to-minutes" title="Copiar mensagens para a ata de uma reunião">${icon("file", 14)} Salvar na ata</button>
    </div>
    <div class="chat-list" id="chat-list"></div>
    <form data-form="chat-send" class="chat-form">
      <label class="icon-btn file-btn" title="Enviar imagem ou arquivo">${icon("clip", 18)}<input type="file" hidden data-change="chat-file"></label>
      <textarea name="text" id="chat-input" rows="1" placeholder="Escreva uma mensagem…" maxlength="2000"></textarea>
      <button class="icon-btn send" title="Enviar (Enter)">${icon("right", 18)}</button>
    </form>
  </section>`;
}

export function renderChat() {
  const box = $("#chat-list");
  if (!box) return;
  // só redesenha se algo mudou (evita perder a posição da rolagem)
  const key = S.chat.map((m) => m.id + JSON.stringify(m.reactions || {}) + (m.text || "").length).join("|");
  if (key === C.renderedKey) { if (chatVisible()) markChatRead(); return; }
  C.renderedKey = key;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  let html = "", lastDay = "", lastAuthor = "", lastTime = 0;
  for (const m of S.chat) {
    const d = toDate(m.at) || new Date();
    const day = d.toLocaleDateString("sv-SE");
    if (day !== lastDay) {
      html += `<div class="chat-day"><span>${day === todayStr() ? "Hoje" : fmtDay(day)}</span></div>`;
      lastDay = day; lastAuthor = "";
    }
    const mine = m.authorUid === uid();
    const grouped = m.authorUid === lastAuthor && d.getTime() - lastTime < 5 * 60 * 1000;
    lastAuthor = m.authorUid; lastTime = d.getTime();
    const reacts = Object.entries(m.reactions || {}).filter(([, us]) => (us || []).length);
    html += `
    <div class="msg ${mine ? "mine" : ""} ${grouped ? "grouped" : ""}" data-mid="${m.id}">
      ${!mine && !grouped ? `<span class="avatar sm">${esc(initials(m.authorName))}</span>` : `<span class="msg-spacer"></span>`}
      <div class="msg-col">
        ${!grouped ? `<div class="msg-meta">${mine ? "" : `<strong>${esc(m.authorName)}</strong>`}<span>${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span></div>` : ""}
        <div class="bubble" tabindex="0">
          ${m.file ? fileBlock(m.file) : ""}
          ${m.text ? `<div>${richText(m.text)}</div>` : ""}
          <div class="msg-tools">
            ${Object.entries(REACTIONS).map(([k, e]) => `<button data-action="chat-react" data-mid="${m.id}" data-r="${k}" title="Reagir">${e}</button>`).join("")}
            ${mine ? `<button data-action="chat-delete" data-mid="${m.id}" title="Apagar">${icon("trash", 13)}</button>` : ""}
          </div>
        </div>
        ${reacts.length ? `<div class="reactions">${reacts.map(([k, us]) => `<button class="${us.includes(uid()) ? "me" : ""}" data-action="chat-react" data-mid="${m.id}" data-r="${k}" title="${esc(us.map(nameOf).join(", "))}">${REACTIONS[k] || "👍"} ${us.length}</button>`).join("")}</div>` : ""}
      </div>
    </div>`;
  }
  box.innerHTML = html || `<div class="chat-empty">${icon("msg", 26)}<p>Nenhuma mensagem ainda.</p><p class="muted small">Diga oi para a equipe 👋</p></div>`;
  if (nearBottom || !box.dataset.ready) box.scrollTop = box.scrollHeight;
  box.dataset.ready = "1";
  if (chatVisible()) markChatRead();
}
const nameOf = (id) => S.members.find((m) => m.id === id)?.name || "—";
function fileBlock(f) {
  if ((f.type || "").startsWith("image/")) return `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img class="msg-img" src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy"></a>`;
  return `<a class="msg-file" href="${esc(f.url)}" target="_blank" rel="noopener">${icon("file", 18)}<span>${esc(f.name)}<small>${fmtSize(f.size)}</small></span>${icon("download", 15)}</a>`;
}

// ---------- Enviar ----------
async function send(text, file = null) {
  if (!text && !file) return;
  await addDoc(msgsRef(), { text: text || "", file, authorUid: uid(), authorName: S.member.name, at: serverTimestamp(), reactions: {} });
}
Object.assign(forms, {
  "chat-send": async (f) => {
    const text = f.text.value.trim();
    if (!text) return;
    f.text.value = ""; autosize(f.text);
    try { await send(text); } catch (err) { errH(err); f.text.value = text; }
  },
});
Object.assign(changes, {
  "chat-file": async (el) => {
    const file = el.files[0]; el.value = "";
    if (!file) return;
    const meta = await uploadWithToast(file, "rooms/chat");
    if (meta) send($("#chat-input")?.value.trim() || "", meta).then(() => { const i = $("#chat-input"); if (i) i.value = ""; }).catch(errH);
  },
});
Object.assign(actions, {
  "chat-react": async (el) => {
    const m = S.chat.find((x) => x.id === el.dataset.mid);
    if (!m) return;
    const k = el.dataset.r, has = (m.reactions?.[k] || []).includes(uid());
    try { await updateDoc(doc(db, "rooms", "principal", "messages", m.id), { [`reactions.${k}`]: has ? arrayRemove(uid()) : arrayUnion(uid()) }); } catch (err) { errH(err); }
  },
  "chat-delete": async (el) => {
    const m = S.chat.find((x) => x.id === el.dataset.mid);
    if (!m || !confirm("Apagar esta mensagem?")) return;
    try { await deleteDoc(doc(db, "rooms", "principal", "messages", m.id)); if (m.file?.path) removeStored(m.file.path); } catch (err) { errH(err); }
  },
  "chat-to-minutes": () => {
    const meetings = [...S.meetings].sort((a, b) => (b.start || "").localeCompare(a.start || "")).slice(0, 30);
    if (!meetings.length) { toast("Agende uma reunião primeiro para ter onde salvar a ata."); return; }
    const todays = meetings.find((m) => (m.start || "").slice(0, 10) === todayStr());
    openForm({
      title: "Salvar conversa na ata", submit: "Salvar na ata",
      fields: [
        { name: "meeting", label: "Reunião", type: "select", full: true, value: (todays || meetings[0]).id,
          options: meetings.map((m) => [m.id, `${fmtDay(m.start)} ${m.start?.slice(11, 16) || ""} · ${m.title}`]) },
        { name: "range", label: "Quais mensagens", type: "select", full: true, value: "hoje",
          options: [["hora", "Última 1 hora"], ["hoje", "Mensagens de hoje"], ["30", "Últimas 30 mensagens"], ["100", "Últimas 100 mensagens"]] },
      ],
      onSubmit: async (v) => {
        let list = S.chat;
        if (v.range === "hora") list = list.filter((m) => (toDate(m.at)?.getTime() || 0) > Date.now() - 3600000);
        else if (v.range === "hoje") list = list.filter((m) => toDate(m.at)?.toLocaleDateString("sv-SE") === todayStr());
        else list = list.slice(-Number(v.range));
        if (!list.length) { toast("Nenhuma mensagem nesse período."); return false; }
        const m = S.meetings.find((x) => x.id === v.meeting);
        const lines = list.map((x) => `[${toDate(x.at)?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}] ${x.authorName}: ${x.text || ""}${x.file ? ` (arquivo: ${x.file.name})` : ""}`);
        const block = `— Conversa do bate-papo (${list.length} mensagens) —\n${lines.join("\n")}`;
        await updateDoc(doc(db, "meetings", m.id), { minutes: (m.minutes ? m.minutes + "\n\n" : "") + block, updatedAt: serverTimestamp() });
        toast("Conversa salva na ata da reunião.");
      },
    });
  },
});

// Enter envia, Shift+Enter quebra linha; caixa cresce com o texto
function autosize(t) { t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; }
document.addEventListener("keydown", (e) => {
  if (e.target.id === "chat-input" && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});
document.addEventListener("input", (e) => { if (e.target.id === "chat-input") autosize(e.target); });
