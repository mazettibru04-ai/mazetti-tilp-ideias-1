// =============================================================
//  REUNIÕES: sala virtual com cadeiras em tempo real + agenda e atas.
//  A chamada abre no Jitsi Meet (gratuito) numa aba nova, ou no link fixo
//  de Zoom/Meet definido em Configurações.
//  Coleções: rooms/principal (cadeiras) e meetings
// =============================================================
import {
  db, doc, addDoc, updateDoc, deleteDoc, collection, serverTimestamp, runTransaction, deleteField
} from "../firebase.js";
import {
  S, actions, $, esc, icon, toast, errH, uid, initials, fmtDay, todayStr, optionList, openForm, openDialog,
  closeDialog, clientName, waLink, badge, richText, memberName, scheduleRender, renderHooks
} from "../core.js";
import { ensureJitsiRoom, mainRoomLink } from "./config.js";
import { addHistory } from "./clientes.js";
import { chatShell, renderChat } from "./chat.js";

const SEATS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"];
const STALE_MS = 3 * 60 * 1000;   // cadeira sem sinal por 3 min = livre
const roomRef = () => doc(db, "rooms", "principal");
let heartbeat = null;

// ---------- Presença (quem está sentado) ----------
function seatsNow() {
  const out = {};
  const seats = S.room?.seats || {};
  for (const k of SEATS) {
    const s = seats[k];
    if (s && s.uid && Date.now() - (s.at || 0) < STALE_MS) out[k] = s;
  }
  return out;
}
const mySeat = () => Object.entries(seatsNow()).find(([, s]) => s.uid === uid())?.[0] || null;

export function startPresence() {
  stopPresence();
  heartbeat = setInterval(() => {
    const k = mySeat();
    if (k) runTransaction(db, async (tr) => {
      tr.set(roomRef(), { seats: { [k]: { uid: uid(), name: S.member.name, at: Date.now() } } }, { merge: true });
    }).catch(() => {});
    scheduleRender(); // atualiza cadeiras "abandonadas"
  }, 60 * 1000);
  window.addEventListener("beforeunload", leaveSeatQuiet);
}
export function stopPresence() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  window.removeEventListener("beforeunload", leaveSeatQuiet);
}
function leaveSeatQuiet() { const k = mySeat(); if (k) updateSeat({ [k]: deleteField() }); }
const updateSeat = (patch) => runTransaction(db, async (tr) => { tr.set(roomRef(), { seats: patch }, { merge: true }); });

async function sit(seat) {
  try {
    await runTransaction(db, async (tr) => {
      const snap = await tr.get(roomRef());
      const seats = snap.exists() ? snap.data().seats || {} : {};
      const cur = seats[seat];
      if (cur && cur.uid !== uid() && Date.now() - (cur.at || 0) < STALE_MS) throw new Error("ocupada");
      const patch = { [seat]: { uid: uid(), name: S.member.name, at: Date.now() } };
      for (const [k, s] of Object.entries(seats)) if (k !== seat && s?.uid === uid()) patch[k] = deleteField();
      tr.set(roomRef(), { seats: patch }, { merge: true });
    });
    toast("Você sentou. Clique em “Entrar na chamada” quando quiser.");
  } catch (err) {
    if (err.message === "ocupada") toast("Essa cadeira acabou de ser ocupada.");
    else errH(err);
  }
}

// ---------- Links ----------
async function roomLink() {
  if (!(S.settings.useFixedLink && S.settings.meetingLink)) await ensureJitsiRoom();
  return mainRoomLink();
}
const meetingLink = (m) => m.link || mainRoomLink();
function withName(link) {
  if (!link.includes("meet.jit.si")) return link;
  return `${link}#userInfo.displayName=${encodeURIComponent(JSON.stringify(S.member.name))}&config.prejoinConfig.enabled=false`;
}
function inviteText(m) {
  const when = m.start ? `${fmtDay(m.start)} às ${m.start.slice(11, 16)}` : "";
  return `Olá! Você está convidado para a reunião "${m.title}" com a Mazetti & Tilp${when ? " em " + when : ""}.\nLink da chamada: ${meetingLink(m)}`;
}

// ---------- Tela ----------
export default {
  id: "reunioes", title: "Reuniões", icon: "reunioes",
  mount() {
    if (S.settings && !S.settings.jitsiRoom && S.loaded.settings) ensureJitsiRoom().catch(() => {});
    return `
    <div class="page-head">
      <div><h2>Sala de reuniões</h2><p class="muted">Clique numa cadeira livre para entrar na sala</p></div>
      <button class="btn primary" data-action="new-meeting">${icon("calendar", 16)} Agendar reunião</button>
    </div>
    <div class="room-layout">
      <section class="card room-card"><div class="room" id="room"></div></section>
      <aside class="room-aside">
        <div class="card room-side" id="room-side"></div>
        ${chatShell()}
      </aside>
    </div>
    <div class="grid-2col mt">
      <section class="card"><div class="sec-head"><h3>Próximas reuniões</h3></div><div id="meet-next"></div></section>
      <section class="card"><div class="sec-head"><h3>Histórico</h3></div><div id="meet-past"></div></section>
    </div>`;
  },
  render() {
    const seats = seatsNow(), mine = mySeat();
    $("#room").innerHTML = `
      <div class="room-screen">${icon("reunioes", 16)} Sala principal · Mazetti &amp; Tilp</div>
      <div class="room-plant p1"></div><div class="room-plant p2"></div>
      <div class="room-table"><span class="logo">M&amp;T</span></div>
      ${SEATS.map((k, i) => {
        const s = seats[k];
        const me = s?.uid === uid();
        return `<button class="seat seat-${i + 1} ${s ? "taken" : "free"} ${me ? "me" : ""}" data-action="${s ? (me ? "leave-seat" : "noop") : "sit"}" data-seat="${k}"
                  title="${s ? esc(s.name) + (me ? " (você) — clique para sair" : "") : "Cadeira livre — clique para sentar"}">
          <span class="seat-chair">${s ? `<span class="seat-avatar">${esc(initials(s.name))}</span>` : icon("plus", 16)}</span>
          <span class="seat-name">${s ? esc(me ? "Você" : s.name.split(" ")[0]) : "Livre"}</span>
        </button>`;
      }).join("")}`;

    const present = Object.values(seats);
    const link = mainRoomLink();
    $("#room-side").innerHTML = mine ? `
      <div class="in-room"><span class="pulse"></span> Você está na sala</div>
      <button class="btn primary big full" data-action="join-call">${icon("reunioes", 20)} Entrar na chamada</button>
      <p class="muted small center">${S.settings.useFixedLink && S.settings.meetingLink ? "Abre o link fixo da empresa" : "Abre o Jitsi Meet numa aba nova (grátis, sem limite)"}</p>
      <div class="row gap wrap">
        <button class="btn sm" data-action="copy-room-invite">${icon("copy", 14)} Copiar convite</button>
        <a class="btn sm" href="https://wa.me/?text=${encodeURIComponent("Entre na nossa sala de reunião: " + link)}" target="_blank" rel="noopener">${icon("whatsapp", 14)} WhatsApp</a>
      </div>
      <button class="btn sm ghost full" data-action="leave-seat">${icon("logout", 14)} Levantar da cadeira</button>`
      : `<div class="room-empty">${icon("reunioes", 28)}<p><strong>Escolha uma cadeira</strong></p><p class="muted small">Quando você senta, os outros veem que você está na sala, e o botão para entrar na chamada aparece aqui.</p></div>`;
    $("#room-side").innerHTML += `
      <div class="side-block"><h4>Na sala agora (${present.length})</h4>
        ${present.length ? present.map((s) => `<div class="mini-row">${`<span class="avatar sm">${esc(initials(s.name))}</span>`}<span>${esc(s.name)}</span></div>`).join("") : `<p class="muted small">Ninguém na sala.</p>`}
      </div>`;

    const nowStr = new Date().toLocaleString("sv-SE").replace(" ", "T").slice(0, 16);
    const upcoming = S.meetings.filter((m) => m.status === "agendada" && (m.start || "") >= todayStr());
    const past = S.meetings.filter((m) => !upcoming.includes(m)).sort((a, b) => (b.start || "").localeCompare(a.start || "")).slice(0, 30);
    $("#meet-next").innerHTML = upcoming.length ? upcoming.map((m) => meetingCard(m, nowStr)).join("") : `<p class="muted small">Nenhuma reunião agendada.</p>`;
    renderChat();
    $("#meet-past").innerHTML = past.length ? past.map((m) => meetingCard(m, nowStr)).join("") : `<p class="muted small">As reuniões realizadas aparecem aqui, com a ata.</p>`;
  },
};

function meetingCard(m, nowStr) {
  const [y, mo, d] = (m.start || "").slice(0, 10).split("-");
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const cli = m.clientId ? clientName(m.clientId) : "";
  const isToday = (m.start || "").slice(0, 10) === todayStr();
  const st = m.status === "realizada" ? badge("Realizada", "tone-ok") : m.status === "cancelada" ? badge("Cancelada", "") :
    (m.start || "") < nowStr ? badge("Pendente de ata", "tone-warn") : isToday ? badge("Hoje", "tone-accent") : "";
  return `
  <div class="meeting">
    <div class="date-block"><strong>${d || "--"}</strong><span>${mo ? meses[+mo - 1] : ""}</span></div>
    <div class="meeting-main">
      <div class="row gap wrap"><strong>${esc(m.title)}</strong>${st}</div>
      <span class="muted small">${icon("clock", 13)} ${m.start ? m.start.slice(11, 16) : ""}${m.duration ? ` · ${m.duration} min` : ""}
        ${cli ? ` · <a href="#/clientes/${m.clientId}">${esc(cli)}</a>` : ""}</span>
      ${(m.participants || []).length ? `<div class="avatars">${m.participants.map((p) => `<span class="avatar xs" title="${esc(memberName(p))}">${esc(initials(memberName(p)))}</span>`).join("")}</div>` : ""}
      ${m.agenda ? `<p class="small clamp">${esc(m.agenda)}</p>` : ""}
      ${m.minutes ? `<details class="small"><summary>Ata</summary><p>${richText(m.minutes)}</p></details>` : ""}
    </div>
    <div class="meeting-actions">
      ${m.status === "agendada" ? `<a class="btn sm primary" href="${esc(withName(meetingLink(m)) || "#")}" target="_blank" rel="noopener">${icon("external", 14)} Entrar</a>
        <button class="icon-btn sm" data-action="meet-invite" data-mid="${m.id}" title="Copiar convite">${icon("copy", 15)}</button>
        <button class="icon-btn sm" data-action="meet-wa" data-mid="${m.id}" title="Enviar convite pelo WhatsApp">${icon("whatsapp", 15)}</button>` : ""}
      <button class="icon-btn sm" data-action="meet-minutes" data-mid="${m.id}" title="Ata / resumo">${icon("file", 15)}</button>
      <button class="icon-btn sm" data-action="meet-edit" data-mid="${m.id}" title="Editar">${icon("edit", 15)}</button>
      <button class="icon-btn sm" data-action="meet-delete" data-mid="${m.id}" title="Excluir">${icon("trash", 15)}</button>
    </div>
  </div>`;
}

// ---------- Agendar / editar ----------
export function meetingForm(m = {}) {
  const def = new Date(Date.now() + 86400000);
  def.setMinutes(0);
  const start = m.start || def.toLocaleString("sv-SE").replace(" ", "T").slice(0, 16);
  openForm({
    title: m.id ? "Editar reunião" : "Agendar reunião", wide: true, submit: m.id ? "Salvar" : "Agendar",
    fields: [
      { name: "title", label: "Título", required: true, full: true, value: m.title, placeholder: "Ex.: Apresentação da proposta do site" },
      { name: "start", label: "Data e hora", type: "datetime-local", required: true, value: start },
      { name: "duration", label: "Duração (minutos)", type: "number", value: m.duration ?? 30 },
      { name: "clientId", label: "Cliente (opcional)", type: "select", options: [["", "— Nenhum —"], ...S.clients.map((c) => [c.id, c.name])], value: m.clientId || "" },
      { name: "status", label: "Status", type: "select", options: [["agendada", "Agendada"], ["realizada", "Realizada"], ["cancelada", "Cancelada"]], value: m.status || "agendada" },
      { name: "participants", label: "Participantes", type: "checks", options: S.members.map((x) => [x.id, x.name]), value: m.participants || S.members.map((x) => x.id) },
      { name: "link", label: "Link da chamada (vazio = sala principal da empresa)", value: m.link || "", full: true, placeholder: "https://…" },
      { name: "agenda", label: "Pauta", type: "textarea", value: m.agenda, placeholder: "Assuntos a tratar…" },
    ],
    onSubmit: async (v) => {
      v.duration = Number(v.duration) || null;
      if (m.id) await updateDoc(doc(db, "meetings", m.id), { ...v, updatedAt: serverTimestamp() });
      else {
        if (!v.link) await roomLink().catch(() => {});
        await addDoc(collection(db, "meetings"), { ...v, minutes: "", createdBy: uid(), createdAt: serverTimestamp() });
        if (v.clientId) addHistory(v.clientId, { type: "reuniao", text: `Reunião agendada: "${v.title}" em ${fmtDay(v.start)} às ${v.start.slice(11, 16)}` });
      }
      toast(m.id ? "Reunião atualizada." : "Reunião agendada!");
    },
  });
}

function minutesDialog(m) {
  openForm({
    title: `Ata — ${m.title}`, wide: true, submit: "Salvar ata",
    fields: [
      { name: "minutes", label: "Resumo / ata da reunião", type: "textarea", rows: 8, value: m.minutes, placeholder: "O que foi decidido, próximos passos, responsáveis…" },
      { name: "done", label: "Marcar reunião como realizada", type: "checkbox", value: m.status !== "cancelada" },
      ...(m.clientId ? [{ name: "toHistory", label: `Salvar no histórico de ${clientName(m.clientId)}`, type: "checkbox", value: !m.minutesSaved }] : []),
    ],
    onSubmit: async (v) => {
      const patch = { minutes: v.minutes, updatedAt: serverTimestamp() };
      if (v.done) patch.status = "realizada";
      if (v.toHistory && v.minutes) patch.minutesSaved = true;
      await updateDoc(doc(db, "meetings", m.id), patch);
      if (v.toHistory && v.minutes) await addHistory(m.clientId, { type: "reuniao", text: `Ata da reunião "${m.title}" (${fmtDay(m.start)}):\n${v.minutes}` });
      toast("Ata salva.");
    },
  });
}

const findM = (el) => S.meetings.find((m) => m.id === el.dataset.mid);
Object.assign(actions, {
  noop: () => toast("Essa cadeira está ocupada."),
  sit: (el) => sit(el.dataset.seat),
  "leave-seat": async () => {
    const k = mySeat();
    if (!k) return;
    try { await updateSeat({ [k]: deleteField() }); toast("Você saiu da sala."); } catch (err) { errH(err); }
  },
  "join-call": async () => {
    const w = window.open("about:blank", "_blank"); // abre já (evita bloqueio de pop-up)
    try {
      const link = await roomLink();
      if (!link) { w?.close(); toast("Defina o link da sala em Configurações."); return; }
      if (w) w.location.href = withName(link); else location.href = withName(link);
    } catch (err) { w?.close(); errH(err); }
  },
  "copy-room-invite": async () => {
    const link = await roomLink();
    navigator.clipboard.writeText(`Entre na sala de reunião da Mazetti & Tilp: ${link}`).then(() => toast("Convite copiado!"));
  },
  "new-meeting": (el) => meetingForm({ clientId: el.dataset.client || "" }),
  "meet-edit": (el) => meetingForm(findM(el)),
  "meet-minutes": (el) => minutesDialog(findM(el)),
  "meet-invite": (el) => navigator.clipboard.writeText(inviteText(findM(el))).then(() => toast("Convite copiado! Cole no WhatsApp ou e-mail.")),
  "meet-wa": (el) => {
    const m = findM(el);
    const phone = S.clients.find((c) => c.id === m.clientId)?.phone;
    window.open(phone ? waLink(phone, inviteText(m)) : `https://wa.me/?text=${encodeURIComponent(inviteText(m))}`, "_blank", "noopener");
  },
  "meet-delete": async (el) => {
    const m = findM(el);
    if (!m || !confirm(`Excluir a reunião "${m.title}"?`)) return;
    try { await deleteDoc(doc(db, "meetings", m.id)); } catch (err) { errH(err); }
  },
});
