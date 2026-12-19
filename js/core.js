// =============================================================
//  NÚCLEO: estado, utilidades, ícones, formulários, anexos, gráficos
//  e cálculos de negócio usados por várias áreas.
// =============================================================
import {
  storage, ref, uploadBytesResumable, getDownloadURL, deleteObject
} from "./firebase.js";

// ---------- Estado global ----------
export const S = {
  user: null, member: null,
  // dados em tempo real
  members: [], invites: [], ideas: [], tasks: [],
  clients: [], products: [], transactions: [], meetings: [],
  goals: [], companyDocs: [], assets: [], chat: [],
  room: { seats: {} }, settings: {},
  loaded: {},                 // quais coleções já chegaram pelo menos uma vez
  route: { view: "painel", id: null },
  unsubs: [],
};

// ---------- Registro de eventos (cada módulo registra os seus) ----------
export const actions = {};   // data-action="nome"
export const changes = {};   // data-change="nome"
export const inputs = {};    // data-input="nome"
export const forms = {};     // <form data-form="nome">
export const renderHooks = []; // funções chamadas depois de cada renderização

// ---------- Utilidades ----------
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const uid = () => S.user?.uid;
export const rid = () => Math.random().toString(36).slice(2, 10);
export const initials = (name) => (name || "?").split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
export const memberName = (id) => S.members.find((m) => m.id === id)?.name || "—";
export const clientName = (id) => S.clients.find((c) => c.id === id)?.name || "";
export const optionList = (items, selected, getId = (x) => x, getLabel = (x) => x) =>
  items.map((x) => `<option value="${esc(getId(x))}" ${String(getId(x)) === String(selected ?? "") ? "selected" : ""}>${esc(getLabel(x))}</option>`).join("");
export const pairs = (obj) => Object.entries(obj); // {id: label} -> [[id,label]]

const moneyFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "EUR" });
export const money = (n) => moneyFmt.format(Number(n) || 0);
export const moneyShort = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1000) return "€" + (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "k";
  return "€" + Math.round(v);
};

// --- datas (texto "aaaa-mm-dd" para evitar problemas de fuso horário) ---
export const todayStr = () => new Date().toLocaleDateString("sv-SE");
export const monthKey = (s = todayStr()) => s.slice(0, 7);
export function addMonths(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function addDays(s, n) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d + n).toLocaleDateString("sv-SE");
}
export function daysUntil(s) {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  const [ty, tm, td] = todayStr().split("-").map(Number);
  return Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / 86400000);
}
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthLabel = (ym) => { const [y, m] = ym.split("-"); return `${MESES[+m - 1]}/${y.slice(2)}`; };
export const monthLong = (ym) => { const [y, m] = ym.split("-"); return `${MESES_LONGOS[+m - 1]} de ${y}`; };
export function toDate(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === "function") return ts.toDate();
  return new Date(ts);
}
export function fmtDate(ts, withTime = false) {
  const d = toDate(ts);
  if (!d || isNaN(d)) return "";
  return withTime
    ? d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR");
}
export function fmtDay(s) {
  if (!s) return "";
  const [y, m, d] = s.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
export function fmtDateTimeLocal(s) { // "aaaa-mm-ddThh:mm"
  if (!s) return "";
  return fmtDay(s) + (s.length > 10 ? " às " + s.slice(11, 16) : "");
}
export function fmtSize(b) {
  if (!b) return "";
  if (b < 1024) return b + " B";
  if (b < 1048576) return Math.round(b / 1024) + " KB";
  return (b / 1048576).toFixed(1) + " MB";
}
export function richText(t) {
  return esc(t)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, "<br>");
}
export const onlyDigits = (s) => String(s || "").replace(/\D/g, "");
export function waLink(phone, text = "") {
  let d = onlyDigits(phone);
  if (d.length === 9) d = "34" + d; // número espanhol sem prefixo
  return `https://wa.me/${d}${text ? "?text=" + encodeURIComponent(text) : ""}`;
}
export const mapsLink = (addr) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;

// ---------- Avisos ----------
let toastTimer;
export function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3400);
}
export function errH(err) {
  console.error(err);
  const c = err?.code || "";
  if (c === "permission-denied") toast("Sem permissão. Confira se as regras novas foram publicadas no Firebase.");
  else toast("Erro: " + (err?.message || err));
}

// ---------- Renderização agendada ----------
let renderQueued = false;
export let renderFn = () => {};
export function setRenderFn(fn) { renderFn = fn; }
export function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderFn(); });
}

// ---------- Ícones (traço fino, estilo consistente) ----------
const P = {
  painel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  ideias: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z"/>',
  tarefas: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  clientes: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4"/>',
  reunioes: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  faturamento: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  gestao: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  estoque: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12M7.5 4.2l9 5.2"/>',
  equipe: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  config: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  whatsapp: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  clip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  euro: '<path d="M4 10h12M4 14h9M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  chevrons: '<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>',
};
export const icon = (name, size = 18) =>
  `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

// ---------- Componentes HTML reutilizáveis ----------
export const kpi = (label, value, sub = "", tone = "", ic = "") => `
  <div class="kpi ${tone}">
    <div class="kpi-top">${ic ? `<span class="kpi-ic">${icon(ic, 16)}</span>` : ""}<span>${esc(label)}</span></div>
    <div class="kpi-value">${value}</div>
    ${sub ? `<div class="kpi-sub">${sub}</div>` : ""}
  </div>`;
export const badge = (text, cls = "") => `<span class="badge ${cls}">${esc(text)}</span>`;
export const empty = (msg, btn = "") => `<div class="empty"><p class="muted">${msg}</p>${btn}</div>`;
export const avatar = (name, cls = "") => `<span class="avatar ${cls}" title="${esc(name)}">${esc(initials(name))}</span>`;
export const progress = (pct) => `<div class="progress-bar"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></div>`;

// ---------- Diálogos e formulários genéricos ----------
export function openDialog(html, cls = "") {
  const d = $("#dialog");
  d.innerHTML = `<div class="dialog-card ${cls}">${html}</div>`;
  d.hidden = false;
  document.body.classList.add("no-scroll");
  return d.firstElementChild;
}
export function closeDialog() {
  const d = $("#dialog");
  if (!d) return;
  d.hidden = true;
  d.innerHTML = "";
  if ($("#idea-modal").hidden) document.body.classList.remove("no-scroll");
}

/**
 * Abre um formulário em diálogo.
 * fields: [{ name, label, type, value, options:[[valor,rótulo]], required, full, placeholder, help, accept, step }]
 * tipos: text, email, tel, number, money, date, datetime-local, select, textarea, file, checks, color
 * onSubmit(valores, form) → se devolver false, o diálogo continua aberto.
 */
export function openForm({ title, fields, submit = "Salvar", onSubmit, wide = false }) {
  const html = `
    <form class="form-dialog" novalidate>
      <div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-action="close-dialog">${icon("x")}</button></div>
      <div class="form-grid">${fields.map(fieldHTML).join("")}</div>
      <p class="form-msg" data-msg></p>
      <div class="dialog-actions">
        <button type="button" class="btn" data-action="close-dialog">Cancelar</button>
        <button class="btn primary" type="submit">${esc(submit)}</button>
      </div>
    </form>`;
  const card = openDialog(html, wide ? "wide" : "");
  const form = card.querySelector("form");
  form.querySelector("input:not([type=checkbox]):not([type=file]),select,textarea")?.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = form.querySelector("[data-msg]");
    msg.textContent = "";
    // validação simples dos obrigatórios
    for (const f of fields) {
      if (!f.required) continue;
      const el = form.elements[f.name];
      if (el && !String(el.value || "").trim()) { msg.textContent = `Preencha: ${f.label}`; el.focus(); return; }
    }
    const values = {};
    for (const f of fields) {
      if (f.type === "section") continue;
      if (f.type === "checks") values[f.name] = $$(`input[name="${f.name}"]:checked`, form).map((i) => i.value);
      else if (f.type === "file") values[f.name] = form.elements[f.name]?.files?.[0] || null;
      else if (f.type === "number" || f.type === "money") { const v = form.elements[f.name].value; values[f.name] = v === "" ? null : Number(String(v).replace(",", ".")); }
      else if (f.type === "checkbox") values[f.name] = form.elements[f.name].checked;
      else values[f.name] = String(form.elements[f.name]?.value ?? "").trim();
    }
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      const r = await onSubmit(values, form);
      if (r !== false) closeDialog();
    } catch (err) { errH(err); }
    btn.disabled = false;
  });
  return form;
}
function fieldHTML(f) {
  const full = f.full || ["textarea", "checks", "section", "file"].includes(f.type) ? " full" : "";
  const req = f.required ? " required" : "";
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
  const help = f.help ? `<small class="muted">${f.help}</small>` : "";
  const v = f.value ?? "";
  let input;
  switch (f.type) {
    case "section": return `<div class="form-section full">${esc(f.label)}</div>`;
    case "select": input = `<select name="${f.name}"${req}>${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(lab)}</option>`).join("")}</select>`; break;
    case "textarea": input = `<textarea name="${f.name}" rows="${f.rows || 4}"${req}${ph}>${esc(v)}</textarea>`; break;
    case "checks": input = `<div class="checks">${f.options.map(([val, lab]) => `<label class="check"><input type="checkbox" name="${f.name}" value="${esc(val)}" ${(v || []).includes(val) ? "checked" : ""}> ${esc(lab)}</label>`).join("")}</div>`; break;
    case "checkbox": return `<label class="check full"><input type="checkbox" name="${f.name}" ${v ? "checked" : ""}> ${esc(f.label)}</label>`;
    case "file": input = `<input type="file" name="${f.name}" ${f.accept ? `accept="${f.accept}"` : ""}>`; break;
    case "money": input = `<input type="number" name="${f.name}" step="0.01" min="0" value="${esc(v)}"${req}${ph} inputmode="decimal">`; break;
    default: input = `<input type="${f.type || "text"}" name="${f.name}" value="${esc(v)}"${req}${ph}${f.step ? ` step="${f.step}"` : ""}>`;
  }
  return `<label class="field${full}"><span>${esc(f.label)}${f.required ? " *" : ""}</span>${input}${help}</label>`;
}

// ---------- Anexos (Firebase Storage) ----------
export const MAX_FILE = 10 * 1024 * 1024;
export function storageError(err) {
  console.error(err);
  const c = err?.code || "";
  if (c === "storage/unauthorized" || c === "storage/unknown" || /402|403|billing|Blaze/i.test(err?.message || ""))
    return "Não foi possível enviar. Os anexos precisam do plano Blaze ativo e das regras novas do Storage (veja o LEIAME).";
  return "Erro ao enviar o arquivo.";
}
/** Envia um arquivo e devolve { name, url, path, size, type }. */
export async function uploadFile(file, prefix, onProgress) {
  if (file.size > MAX_FILE) throw new Error(`"${file.name}" passa de 10 MB.`);
  const safe = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `${prefix}/${Date.now()}_${safe}`;
  const r = ref(storage, path);
  await new Promise((resolve, reject) => {
    const task = uploadBytesResumable(r, file, { contentType: file.type || "application/octet-stream" });
    task.on("state_changed", (s) => onProgress?.(Math.round((s.bytesTransferred / s.totalBytes) * 100)), reject, resolve);
  });
  const url = await getDownloadURL(r);
  return { name: file.name, url, path, size: file.size, type: file.type || "" };
}
export async function removeStored(path) {
  if (!path) return;
  try { await deleteObject(ref(storage, path)); } catch (e) { console.warn(e); }
}
/** Envia com aviso de progresso na tela. */
export async function uploadWithToast(file, prefix) {
  try {
    const meta = await uploadFile(file, prefix, (p) => toast(`Enviando ${file.name}… ${p}%`));
    toast("Arquivo enviado!");
    return meta;
  } catch (err) {
    toast(err?.message?.includes("10 MB") ? err.message : storageError(err));
    return null;
  }
}

// ---------- Gráfico de barras simples (SVG, com dica ao passar o mouse) ----------
/**
 * labels: ["jan/26", ...]; sets: [{ name, values:[...], cls:"s1" }]
 */
export function barChart({ labels, sets, height = 220, width = 640, money: isMoney = true }) {
  const W = width, H = height, padL = 46, padR = 8, padT = 12, padB = 28;
  const max = Math.max(1, ...sets.flatMap((s) => s.values));
  const nice = niceMax(max);
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const groupW = plotW / labels.length;
  const barW = Math.min(26, (groupW * 0.7) / sets.length);
  const gap = 2;
  const fmt = isMoney ? moneyShort : (v) => String(Math.round(v));
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras">`;
  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" class="grid"/>`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="axis" text-anchor="end">${fmt((nice * i) / 4)}</text>`;
  }
  labels.forEach((lab, i) => {
    const gx = padL + groupW * i;
    const totalW = sets.length * barW + (sets.length - 1) * gap;
    let x = gx + (groupW - totalW) / 2;
    const tip = `${lab}: ` + sets.map((s) => `${s.name} ${isMoney ? money(s.values[i]) : s.values[i]}`).join(" · ");
    svg += `<g class="bar-group"><title>${esc(tip)}</title><rect x="${gx}" y="${padT}" width="${groupW}" height="${plotH}" class="hit"/>`;
    sets.forEach((s) => {
      const v = s.values[i] || 0;
      const h = (plotH * v) / nice;
      if (h > 0) {
        const y = padT + plotH - h, r = Math.min(4, h, barW / 2);
        svg += `<path class="${s.cls}" d="M${x},${padT + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${padT + plotH} Z"/>`;
      }
      x += barW + gap;
    });
    svg += `</g><text x="${gx + groupW / 2}" y="${H - 8}" class="axis" text-anchor="middle">${esc(lab)}</text>`;
  });
  svg += `<line x1="${padL}" x2="${W - padR}" y1="${padT + plotH}" y2="${padT + plotH}" class="baseline"/></svg>`;
  const legend = sets.length > 1
    ? `<div class="legend">${sets.map((s) => `<span><i class="${s.cls}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return legend + svg;
}
function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// =============================================================
//  CÁLCULOS DE NEGÓCIO (usados no Painel, Clientes, Faturamento e Gestão)
// =============================================================
export const CLIENT_STATUS = { prospecto: "Prospecto", negociacao: "Em negociação", ativo: "Ativo", pausado: "Pausado", encerrado: "Encerrado" };
export const PRODUCT_STATUS = { ativo: "Ativo", teste: "Teste grátis", vencido: "Vencido", cancelado: "Cancelado" };
export const RECURRENCE = { unico: "Pagamento único", mensal: "Mensal", anual: "Anual" };

export const isOverdue = (t) => t.status !== "pago" && t.dueDate && t.dueDate < todayStr();
export const txStatus = (t) => (t.status === "pago" ? "pago" : isOverdue(t) ? "vencido" : "pendente");

/** Receita recorrente mensal: assinaturas ativas (anual conta 1/12 por mês). */
export function mrr() {
  return S.products.filter((p) => p.status === "ativo").reduce((sum, p) => {
    if (p.recurrence === "mensal") return sum + (Number(p.value) || 0);
    if (p.recurrence === "anual") return sum + (Number(p.value) || 0) / 12;
    return sum;
  }, 0);
}

/** Próximo vencimento/renovação de um produto (texto aaaa-mm-dd) ou null. */
export function nextDue(p) {
  if (p.renewalDate) return p.renewalDate;
  if (!p.startDate || !["mensal", "anual"].includes(p.recurrence)) return null;
  const day = Math.min(28, Number(p.startDate.slice(8, 10)) || 1);
  const t = todayStr();
  let ym = monthKey(t);
  if (p.recurrence === "anual") {
    const sm = p.startDate.slice(5, 7);
    let y = Number(t.slice(0, 4));
    let cand = `${y}-${sm}-${String(day).padStart(2, "0")}`;
    if (cand < t) cand = `${y + 1}-${sm}-${String(day).padStart(2, "0")}`;
    return paidAdvance(p, cand, 12);
  }
  let cand = `${ym}-${String(day).padStart(2, "0")}`;
  if (cand < t) cand = `${addMonths(ym, 1)}-${String(day).padStart(2, "0")}`;
  return paidAdvance(p, cand, 1);
}
/** Se a cobrança daquele mês já foi paga, o próximo vencimento é o período seguinte. */
function paidAdvance(p, cand, months) {
  const paid = S.transactions.find((t) => t.id === `rec_${p.id}_${cand.slice(0, 7)}` && t.status === "pago");
  return paid ? `${addMonths(cand.slice(0, 7), months)}-${cand.slice(8, 10)}` : cand;
}
/** Produtos ativos/em teste com vencimento em até N dias (ou já vencidos). */
export function productAlerts(days = 30) {
  return S.products
    .filter((p) => ["ativo", "teste"].includes(p.status))
    .map((p) => ({ p, due: nextDue(p), d: daysUntil(nextDue(p)) }))
    .filter((x) => x.due && x.d <= days)
    .sort((a, b) => a.d - b.d);
}
export function dueBadge(due) {
  if (!due) return "";
  const d = daysUntil(due);
  if (d < 0) return badge(`Vencido há ${-d}d`, "tone-bad");
  if (d === 0) return badge("Vence hoje", "tone-bad");
  if (d <= 7) return badge(`Vence em ${d}d`, "tone-warn");
  if (d <= 30) return badge(`Vence em ${d}d`, "tone-info");
  return "";
}

/** Números de um cliente: total pago, em aberto, ticket médio e série mensal. */
export function clientStats(cid) {
  const tx = S.transactions.filter((t) => t.type === "receita" && t.clientId === cid);
  const paid = tx.filter((t) => t.status === "pago");
  const total = paid.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const open = tx.filter((t) => t.status !== "pago").reduce((s, t) => s + (Number(t.amount) || 0), 0);
  return { total, open, ticket: paid.length ? total / paid.length : 0, count: paid.length, tx };
}

/** Totais de um mês (competência = campo date do lançamento). */
export function monthTotals(ym) {
  const inMonth = S.transactions.filter((t) => (t.date || "").startsWith(ym));
  const rec = inMonth.filter((t) => t.type === "receita");
  const des = inMonth.filter((t) => t.type === "despesa");
  const sum = (a) => a.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const faturado = sum(rec), recebido = sum(rec.filter((t) => t.status === "pago"));
  const despesas = sum(des);
  return { faturado, recebido, aReceber: faturado - recebido, despesas, despesasPagas: sum(des.filter((t) => t.status === "pago")), lucro: faturado - despesas };
}
export function lastMonths(n, end = monthKey()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addMonths(end, -i));
  return out;
}
/** Valor atual de uma meta (automática ou manual). */
export const GOAL_METRICS = {
  clientes_ativos: "Clientes ativos",
  mrr: "Receita recorrente mensal (€)",
  faturamento_mes: "Faturamento do mês (€)",
  recebido_mes: "Recebido no mês (€)",
  manual: "Manual (eu atualizo o valor)",
};
export function goalCurrent(g) {
  switch (g.metric) {
    case "clientes_ativos": return S.clients.filter((c) => c.status === "ativo").length;
    case "mrr": return mrr();
    case "faturamento_mes": return monthTotals(monthKey()).faturado;
    case "recebido_mes": return monthTotals(monthKey()).recebido;
    default: return Number(g.current) || 0;
  }
}
export const goalIsMoney = (g) => ["mrr", "faturamento_mes", "recebido_mes"].includes(g.metric) || g.unit === "€";
