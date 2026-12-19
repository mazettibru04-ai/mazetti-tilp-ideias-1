// =============================================================
//  ESTOQUE / EQUIPAMENTOS: inventário, com quem está, movimentações,
//  manutenções e alertas de garantia/manutenção.
//  Coleções: assets e assets/{id}/moves
// =============================================================
import {
  db, doc, addDoc, updateDoc, deleteDoc, collection, query, orderBy, onSnapshot, serverTimestamp, getDocs, writeBatch
} from "../firebase.js";
import {
  S, actions, changes, inputs, forms, $, esc, icon, toast, errH, uid, money, fmtDay, fmtDate, todayStr, daysUntil,
  optionList, openForm, scheduleRender, uploadWithToast, removeStored, kpi, badge, memberName, clientName, pairs, richText
} from "../core.js";

const TYPES = ["Computador", "Celular", "Tablet", "Monitor", "Ferramenta", "Material", "Móvel", "Outro"];
const STATES = { uso: "Em uso", guardado: "Guardado", manutencao: "Em manutenção", vendido: "Vendido / baixa" };
const MOVE_KINDS = { movimentacao: ["Movimentação", "repeat"], manutencao: ["Manutenção", "wrench"], nota: ["Nota", "msg"] };
const F = { q: "", type: "", state: "" };
const D = { id: null, moves: [], unsub: null };

const holderOptions = () => [
  ["empresa", "Empresa (guardado)"],
  ...S.members.map((m) => ["m:" + m.id, m.name]),
  ...S.clients.map((c) => ["c:" + c.id, "Cliente: " + c.name]),
];
export function holderLabel(h) {
  if (!h || h === "empresa") return "Empresa";
  if (h.startsWith("m:")) return memberName(h.slice(2));
  if (h.startsWith("c:")) return "Cliente: " + (clientName(h.slice(2)) || "—");
  return h;
}
/** Alertas de garantia e manutenção (até 30 dias). */
function assetAlerts(a) {
  const out = [];
  if (a.state === "vendido") return out;
  const w = daysUntil(a.warrantyUntil), m = daysUntil(a.nextMaintenance);
  if (a.warrantyUntil && w <= 30) out.push(w < 0 ? badge("Garantia vencida", "") : badge(`Garantia acaba em ${w}d`, "tone-warn"));
  if (a.nextMaintenance && m <= 30) out.push(m < 0 ? badge(`Manutenção atrasada`, "tone-bad") : badge(`Manutenção em ${m}d`, "tone-warn"));
  return out;
}
const assetThumb = (a, cls = "") => a.photo?.url
  ? `<img class="asset-img ${cls}" src="${esc(a.photo.url)}" alt="" loading="lazy">`
  : `<span class="asset-img ph ${cls}">${icon("estoque", cls ? 34 : 26)}</span>`;

// ---------- Lista ----------
function listShell() {
  return `
  <div class="page-head">
    <div><h2>Estoque e equipamentos</h2><p class="muted" id="as-count"></p></div>
    <button class="btn primary" data-action="asset-new">${icon("plus", 16)} Novo item</button>
  </div>
  <div class="kpis" id="as-kpis"></div>
  <div class="toolbar">
    <label class="search">${icon("search", 16)}<input type="search" data-input="as-q" placeholder="Buscar por nome, série, local…" value="${esc(F.q)}"></label>
    <select data-change="as-filter" data-key="type"><option value="">Todos os tipos</option>${optionList(TYPES, F.type)}</select>
    <select data-change="as-filter" data-key="state"><option value="">Todos os estados</option>${optionList(pairs(STATES), F.state, (x) => x[0], (x) => x[1])}</select>
  </div>
  <div id="as-list" class="card-grid"></div>`;
}
function renderList() {
  const active = S.assets.filter((a) => a.state !== "vendido");
  const alerts = active.filter((a) => assetAlerts(a).length);
  $("#as-kpis").innerHTML =
    kpi("Itens ativos", active.length, `${S.assets.length} no total`, "", "estoque") +
    kpi("Valor de compra", money(active.reduce((s, a) => s + (+a.purchaseValue || 0), 0)), "itens não vendidos", "accent", "euro") +
    kpi("Em manutenção", S.assets.filter((a) => a.state === "manutencao").length, "", "", "wrench") +
    kpi("Alertas (30 dias)", alerts.length, "garantia ou manutenção", alerts.length ? "warn" : "", "alert");
  const q = F.q.trim().toLowerCase();
  const list = S.assets.filter((a) => (!F.type || a.type === F.type) && (!F.state || a.state === F.state) &&
    (!q || [a.name, a.serial, a.location, a.type, holderLabel(a.holder)].join(" ").toLowerCase().includes(q)));
  $("#as-count").textContent = `${list.length} de ${S.assets.length} ite${S.assets.length === 1 ? "m" : "ns"}`;
  $("#as-list").innerHTML = !S.assets.length
    ? `<div class="empty"><h3>Inventário vazio</h3><p class="muted">Cadastre computadores, celulares, ferramentas e materiais da empresa.</p></div>`
    : !list.length ? `<div class="empty"><p class="muted">Nenhum item com esses filtros.</p></div>`
    : list.map((a) => `
      <a class="asset-card card hover" href="#/estoque/${a.id}">
        ${assetThumb(a)}
        <div class="asset-body">
          <strong>${esc(a.name)}</strong>
          <span class="muted small">${esc(a.type || "")}${a.serial ? " · S/N " + esc(a.serial) : ""}</span>
          <span class="small">${icon("user", 13)} ${esc(holderLabel(a.holder))}${a.location ? ` · ${icon("pin", 13)} ${esc(a.location)}` : ""}</span>
          <div class="row gap wrap">${badge(STATES[a.state] || "—", "as-" + a.state)}${assetAlerts(a).join("")}</div>
        </div>
      </a>`).join("");
}

// ---------- Ficha do item ----------
function detailShell(id) {
  D.id = id; D.moves = [];
  D.unsub = onSnapshot(query(collection(db, "assets", id, "moves"), orderBy("at", "desc")), (s) => {
    D.moves = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })); scheduleRender();
  }, errH);
  return `
  <a class="back-link" href="#/estoque">${icon("back", 16)} Estoque</a>
  <div class="detail-grid">
    <section class="card" id="as-info"></section>
    <section class="card"><div class="sec-head"><h3>Histórico de movimentações e manutenções</h3></div>
      <form data-form="asset-move" class="history-form">
        <textarea name="text" rows="2" placeholder="Ex.: Emprestado ao William para o cliente X · Troca de bateria…"></textarea>
        <div class="row gap wrap">
          <select name="kind">${optionList(pairs(MOVE_KINDS), "movimentacao", (x) => x[0], (x) => x[1][0])}</select>
          <select name="holder"><option value="">Responsável: sem mudança</option>${optionList(holderOptions(), "", (x) => x[0], (x) => "→ " + x[1])}</select>
          <input name="cost" type="number" step="0.01" min="0" placeholder="Custo (€)" class="w-120">
          <span class="spacer"></span><button class="btn primary sm">Registrar</button>
        </div>
      </form>
      <div id="as-moves" class="timeline"></div>
    </section>
  </div>`;
}
function renderDetail(id) {
  const a = S.assets.find((x) => x.id === id);
  if (!a) { $("#as-info").innerHTML = S.loaded.assets ? `<p class="muted">Item não encontrado.</p>` : `<div class="spinner sm"></div>`; return; }
  const rows = [
    ["Tipo", a.type], ["Nº de série", a.serial], ["Com quem está", holderLabel(a.holder)], ["Localização", a.location],
    ["Data de compra", fmtDay(a.purchaseDate)], ["Valor de compra", a.purchaseValue ? money(a.purchaseValue) : ""],
    ["Garantia até", fmtDay(a.warrantyUntil)], ["Próxima manutenção", fmtDay(a.nextMaintenance)],
  ].filter((r) => r[1]);
  const maint = D.moves.filter((m) => m.kind === "manutencao").reduce((s, m) => s + (+m.cost || 0), 0);
  $("#as-info").innerHTML = `
    <div class="asset-head">${assetThumb(a, "lg")}
      <div><h2>${esc(a.name)}</h2><div class="row gap wrap mt-s">
        <select class="status-select as-${a.state}" data-change="asset-state">${optionList(pairs(STATES), a.state, (x) => x[0], (x) => x[1])}</select>${assetAlerts(a).join("")}</div></div>
    </div>
    <dl class="info">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}${maint ? `<dt>Gasto com manutenção</dt><dd>${money(maint)}</dd>` : ""}</dl>
    ${a.notes ? `<div class="notes"><h4>Observações</h4><p>${richText(a.notes)}</p></div>` : ""}
    <div class="row gap wrap mt">
      <button class="btn" data-action="asset-edit">${icon("edit", 16)} Editar</button>
      <label class="btn file-btn">${icon("image", 16)} ${a.photo ? "Trocar foto" : "Adicionar foto"}<input type="file" accept="image/*" hidden data-change="asset-photo"></label>
      <button class="btn danger" data-action="asset-delete">${icon("trash", 16)} Excluir</button>
    </div>`;
  $("#as-moves").innerHTML = D.moves.length ? D.moves.map((m) => {
    const [label, ic] = MOVE_KINDS[m.kind] || MOVE_KINDS.nota;
    return `<div class="tl-item"><span class="tl-dot">${icon(ic, 14)}</span><div class="tl-body">
      <div class="tl-head"><strong>${label}</strong><span class="muted small">${fmtDate(m.at, true)} · ${esc(m.by || "")}</span>
        <button class="link-btn small muted" data-action="asset-del-move" data-mid="${m.id}">apagar</button></div>
      <div>${richText(m.text)}${m.cost ? ` <strong>${money(m.cost)}</strong>` : ""}</div></div></div>`;
  }).join("") : `<p class="muted small">Empréstimos, trocas de responsável e manutenções ficam registrados aqui.</p>`;
}

export default {
  id: "estoque", title: "Estoque", icon: "estoque",
  mount(id) { return id ? detailShell(id) : listShell(); },
  render(id) { id ? renderDetail(id) : renderList(); },
  unmount() { D.unsub?.(); D.unsub = null; D.id = null; },
};

// ---------- Ações ----------
const addMove = (id, data) => addDoc(collection(db, "assets", id, "moves"), { ...data, at: serverTimestamp(), by: S.member.name, byUid: uid() });

function assetForm(a = {}) {
  openForm({
    title: a.id ? "Editar item" : "Novo item", wide: true,
    fields: [
      { name: "name", label: "Nome", required: true, value: a.name, placeholder: "Ex.: Notebook Lenovo ThinkPad" },
      { name: "type", label: "Tipo", type: "select", options: TYPES.map((t) => [t, t]), value: a.type || "Computador" },
      { name: "serial", label: "Número de série", value: a.serial },
      { name: "state", label: "Estado", type: "select", options: pairs(STATES), value: a.state || "uso" },
      { name: "holder", label: "Com quem está", type: "select", options: holderOptions(), value: a.holder || "m:" + uid() },
      { name: "location", label: "Localização", value: a.location, placeholder: "Ex.: Escritório, casa do João…" },
      { name: "purchaseDate", label: "Data de compra", type: "date", value: a.purchaseDate || "" },
      { name: "purchaseValue", label: "Valor de compra (€)", type: "money", value: a.purchaseValue ?? "" },
      { name: "warrantyUntil", label: "Garantia até", type: "date", value: a.warrantyUntil || "" },
      { name: "nextMaintenance", label: "Próxima manutenção", type: "date", value: a.nextMaintenance || "" },
      ...(!a.id ? [{ name: "photo", label: "Foto (opcional)", type: "file", accept: "image/*" }] : []),
      { name: "notes", label: "Observações", type: "textarea", rows: 2, value: a.notes },
    ],
    onSubmit: async (v) => {
      const photo = v.photo; delete v.photo;
      v.purchaseValue = Number(v.purchaseValue) || 0;
      let id = a.id;
      if (id) {
        await updateDoc(doc(db, "assets", id), { ...v, updatedAt: serverTimestamp() });
        if (a.holder !== v.holder) addMove(id, { kind: "movimentacao", text: `Responsável: ${holderLabel(a.holder)} → ${holderLabel(v.holder)}` });
        if (a.state !== v.state) addMove(id, { kind: "nota", text: `Estado: ${STATES[a.state] || "—"} → ${STATES[v.state]}` });
      } else {
        const r = await addDoc(collection(db, "assets"), { ...v, createdBy: uid(), createdAt: serverTimestamp() });
        id = r.id;
        addMove(id, { kind: "nota", text: `Item cadastrado (com ${holderLabel(v.holder)}).` });
        if (photo) { const meta = await uploadWithToast(photo, `assets/${id}`); if (meta) await updateDoc(doc(db, "assets", id), { photo: meta }); }
        location.hash = "#/estoque/" + id;
      }
      toast("Item salvo.");
    },
  });
}

Object.assign(actions, {
  "asset-new": () => assetForm(),
  "asset-edit": () => assetForm(S.assets.find((a) => a.id === D.id)),
  "asset-delete": async () => {
    const a = S.assets.find((x) => x.id === D.id);
    if (!a || !confirm(`Excluir "${a.name}" do inventário?\n\nSe foi vendido, prefira o estado "Vendido / baixa" (mantém o histórico).`)) return;
    try {
      const batch = writeBatch(db);
      (await getDocs(collection(db, "assets", a.id, "moves"))).forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, "assets", a.id));
      await batch.commit();
      if (a.photo?.path) removeStored(a.photo.path);
      location.hash = "#/estoque";
      toast("Item excluído.");
    } catch (err) { errH(err); }
  },
  "asset-del-move": async (el) => {
    if (confirm("Apagar este registro?")) deleteDoc(doc(db, "assets", D.id, "moves", el.dataset.mid)).catch(errH);
  },
});
Object.assign(inputs, { "as-q": (el) => { F.q = el.value; scheduleRender(); } });
Object.assign(changes, {
  "as-filter": (el) => { F[el.dataset.key] = el.value; scheduleRender(); },
  "asset-state": async (el) => {
    const a = S.assets.find((x) => x.id === D.id);
    try {
      await updateDoc(doc(db, "assets", a.id), { state: el.value, updatedAt: serverTimestamp() });
      addMove(a.id, { kind: el.value === "manutencao" ? "manutencao" : "nota", text: `Estado: ${STATES[a.state] || "—"} → ${STATES[el.value]}` });
    } catch (err) { errH(err); }
  },
  "asset-photo": async (el) => {
    const file = el.files[0]; el.value = "";
    const a = S.assets.find((x) => x.id === D.id);
    if (!file || !a) return;
    const meta = await uploadWithToast(file, `assets/${a.id}`);
    if (meta) { if (a.photo?.path) removeStored(a.photo.path); updateDoc(doc(db, "assets", a.id), { photo: meta }).catch(errH); }
  },
});
Object.assign(forms, {
  "asset-move": async (f) => {
    const text = f.text.value.trim(), holder = f.holder.value, cost = Number(f.cost.value) || 0;
    if (!text && !holder) return;
    const a = S.assets.find((x) => x.id === D.id);
    try {
      let t = text;
      if (holder && holder !== a.holder) {
        await updateDoc(doc(db, "assets", a.id), { holder, updatedAt: serverTimestamp() });
        t = `Responsável: ${holderLabel(a.holder)} → ${holderLabel(holder)}` + (text ? `\n${text}` : "");
      }
      await addMove(a.id, { kind: f.kind.value, text: t, cost });
      if (f.kind.value === "manutencao") updateDoc(doc(db, "assets", a.id), { lastMaintenance: todayStr() }).catch(() => {});
      f.reset();
    } catch (err) { errH(err); }
  },
});
