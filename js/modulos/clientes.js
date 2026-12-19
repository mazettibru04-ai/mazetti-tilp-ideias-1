// =============================================================
//  CLIENTES (CRM): lista, ficha completa, produtos/serviços, documentos,
//  linha do tempo e quanto cada cliente já investiu.
//  Coleções: clients, clients/{id}/history, clients/{id}/files, products
// =============================================================
import {
  db, doc, addDoc, updateDoc, deleteDoc, collection, query, orderBy, onSnapshot, serverTimestamp,
  getDocs, writeBatch
} from "../firebase.js";
import {
  S, actions, changes, inputs, forms, $, esc, icon, toast, errH, uid, money, fmtDay, fmtDate, todayStr,
  monthKey, lastMonths, monthLabel, optionList, openForm, scheduleRender, uploadWithToast, removeStored,
  CLIENT_STATUS, PRODUCT_STATUS, RECURRENCE, clientStats, mrr, nextDue, productAlerts, dueBadge, kpi, badge,
  barChart, waLink, mapsLink, richText, initials, txStatus, pairs
} from "../core.js";
import { fileTile } from "./ideias.js";
import { taskRow } from "./tarefas.js";
import { txRow, openTxForm } from "./faturamento.js";

export const SOURCES = ["Indicação", "Prospecção", "Google", "Redes sociais", "WhatsApp", "Wallapop", "Site", "Outro"];
export const PRODUCT_TYPES = ["Sistema de gestão", "Página / site web", "Posicionamento no Google (SEO)", "Manutenção", "Assinatura mensal", "Outro"];
const HISTORY_TYPES = {
  nota: ["Nota", "msg"], trabalho: ["Trabalho entregue", "check"], reuniao: ["Reunião", "reunioes"],
  mensagem: ["Mensagem importante", "whatsapp"], pagamento: ["Pagamento", "euro"], produto: ["Produto/serviço", "repeat"],
  contrato: ["Documento", "file"], alteracao: ["Alteração", "edit"],
};
const DOC_TYPES = { contrato: "Contrato assinado", proposta: "Proposta", comprovante: "Comprovante", outro: "Outro" };

const F = { q: "", status: "", sort: "nome" };
const D = { id: null, history: [], files: [], unsubs: [] }; // cliente aberto

// ---------- Utilidades exportadas ----------
/** Registra um evento na linha do tempo do cliente. */
export async function addHistory(clientId, { type = "nota", text, amount = null, photo = null }) {
  if (!clientId) return;
  try {
    await addDoc(collection(db, "clients", clientId, "history"), {
      type, text, amount, photo, at: serverTimestamp(), authorUid: uid(), authorName: S.member?.name || "",
    });
  } catch (err) { console.warn("Histórico não registrado:", err); }
}
export function clientAvatar(c, cls = "") {
  if (c?.logoUrl) return `<img class="avatar img ${cls}" src="${esc(c.logoUrl)}" alt="">`;
  return `<span class="avatar ${cls}">${esc(initials(c?.name || "?"))}</span>`;
}
const clientMrr = (cid) => S.products.filter((p) => p.clientId === cid && p.status === "ativo")
  .reduce((s, p) => s + (p.recurrence === "mensal" ? +p.value || 0 : p.recurrence === "anual" ? (+p.value || 0) / 12 : 0), 0);

// ---------- Lista ----------
function listShell() {
  return `
  <div class="page-head">
    <div><h2>Clientes</h2><p class="muted" id="cli-count"></p></div>
    <button class="btn primary" data-action="new-client">${icon("plus", 16)} Novo cliente</button>
  </div>
  <div class="kpis" id="cli-kpis"></div>
  <div class="toolbar">
    <label class="search">${icon("search", 16)}<input type="search" data-input="cli-q" placeholder="Buscar por nome, contato, e-mail, NIF…" value="${esc(F.q)}"></label>
    <select data-change="cli-filter" data-key="status"><option value="">Todos os status</option>${optionList(pairs(CLIENT_STATUS), F.status, (x) => x[0], (x) => x[1])}</select>
    <select data-change="cli-filter" data-key="sort">${optionList([["nome", "Nome (A-Z)"], ["recentes", "Mais recentes"], ["investimento", "Maior investimento"], ["mrr", "Maior receita mensal"]], F.sort, (x) => x[0], (x) => x[1])}</select>
  </div>
  <div id="cli-list" class="card list-card"></div>`;
}
function renderList() {
  const alerts = productAlerts(30);
  const receber = S.transactions.filter((t) => t.type === "receita" && t.status !== "pago").reduce((s, t) => s + (+t.amount || 0), 0);
  $("#cli-kpis").innerHTML =
    kpi("Clientes ativos", S.clients.filter((c) => c.status === "ativo").length, `${S.clients.length} no total`, "", "clientes") +
    kpi("Receita recorrente mensal", money(mrr()), "assinaturas ativas", "accent", "repeat") +
    kpi("Total a receber", money(receber), "lançamentos pendentes", receber ? "warn" : "", "euro") +
    kpi("Vencem em 30 dias", alerts.length, alerts.length ? "renovações/vencimentos" : "nada vencendo", alerts.length ? "warn" : "", "clock");

  const q = F.q.trim().toLowerCase();
  let list = S.clients.filter((c) => (!F.status || c.status === F.status) &&
    (!q || [c.name, c.contactName, c.email, c.phone, c.taxId, c.address].join(" ").toLowerCase().includes(q)));
  const inv = (c) => clientStats(c.id).total;
  if (F.sort === "recentes") list.sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
  else if (F.sort === "investimento") list.sort((a, b) => inv(b) - inv(a));
  else if (F.sort === "mrr") list.sort((a, b) => clientMrr(b.id) - clientMrr(a.id));
  $("#cli-count").textContent = `${list.length} de ${S.clients.length} cliente${S.clients.length === 1 ? "" : "s"}`;
  const alertBy = new Map(alerts.map((a) => [a.p.clientId, a]));
  $("#cli-list").innerHTML = !S.clients.length
    ? `<div class="empty"><h3>Nenhum cliente ainda</h3><p class="muted">Cadastre o primeiro cliente da Mazetti &amp; Tilp.</p><button class="btn primary" data-action="new-client">${icon("plus", 16)} Novo cliente</button></div>`
    : !list.length ? `<div class="empty"><p class="muted">Nenhum cliente com esses filtros.</p></div>`
    : list.map((c) => {
        const st = clientStats(c.id), cm = clientMrr(c.id), al = alertBy.get(c.id);
        const nProd = S.products.filter((p) => p.clientId === c.id && p.status === "ativo").length;
        return `
        <a class="row-item" href="#/clientes/${c.id}">
          ${clientAvatar(c)}
          <div class="row-main">
            <strong>${esc(c.name)}</strong>
            <span class="muted small">${esc([c.contactName, c.phone, c.email].filter(Boolean).join(" · ") || "Sem contato cadastrado")}</span>
          </div>
          <div class="row-tags">${badge(CLIENT_STATUS[c.status] || "—", "cs-" + c.status)}${al ? dueBadge(al.due) : ""}</div>
          <div class="row-num hide-sm"><span class="muted small">Produtos ativos</span><strong>${nProd}</strong></div>
          <div class="row-num hide-sm"><span class="muted small">Mensal</span><strong>${money(cm)}</strong></div>
          <div class="row-num"><span class="muted small">Investido</span><strong>${money(st.total)}</strong></div>
          <span class="chev">${icon("right", 18)}</span>
        </a>`;
      }).join("");
}

// ---------- Ficha do cliente ----------
function detailShell(id) {
  // ouvintes das subcoleções deste cliente
  D.id = id; D.history = []; D.files = [];
  D.unsubs.push(onSnapshot(query(collection(db, "clients", id, "history"), orderBy("at", "desc")), (s) => {
    D.history = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })); scheduleRender();
  }, errH));
  D.unsubs.push(onSnapshot(query(collection(db, "clients", id, "files"), orderBy("createdAt", "desc")), (s) => {
    D.files = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })); scheduleRender();
  }, errH));
  return `
  <a class="back-link" href="#/clientes">${icon("back", 16)} Clientes</a>
  <div id="cli-head" class="detail-head card"></div>
  <div class="kpis" id="cli-money"></div>
  <div class="detail-grid">
    <div class="stack-lg">
      <section class="card"><div class="sec-head"><h3>Produtos e serviços</h3><button class="btn sm" data-action="new-product">${icon("plus", 14)} Adicionar</button></div><div id="cli-products"></div></section>
      <section class="card"><div class="sec-head"><h3>Linha do tempo</h3></div>
        <form data-form="cli-history" class="history-form">
          <textarea name="text" rows="2" placeholder="Registrar algo: trabalho entregue, conversa, combinado…"></textarea>
          <div class="row gap wrap">
            <select name="type">${optionList(pairs(HISTORY_TYPES).filter(([k]) => !["produto", "contrato", "alteracao"].includes(k)), "nota", (x) => x[0], (x) => x[1][0])}</select>
            <label class="btn sm file-btn">${icon("image", 14)} <span data-photo-label>Foto (opcional)</span><input type="file" name="photo" accept="image/*" hidden data-change="cli-photo-pick"></label>
            <span class="spacer"></span>
            <button class="btn primary sm">Registrar</button>
          </div>
        </form>
        <div id="cli-history" class="timeline"></div>
      </section>
    </div>
    <div class="stack-lg">
      <section class="card"><h3>Dados do cliente</h3><div id="cli-info"></div></section>
      <section class="card"><div class="sec-head"><h3>Investimento por mês</h3></div><div id="cli-chart"></div></section>
      <section class="card"><div class="sec-head"><h3>Cobranças e pagamentos</h3><button class="btn sm" data-action="cli-new-tx">${icon("plus", 14)} Cobrança</button></div><div id="cli-tx"></div></section>
      <section class="card"><div class="sec-head"><h3>Contratos e documentos</h3><button class="btn sm" data-action="cli-upload">${icon("upload", 14)} Anexar</button></div><div id="cli-files" class="files"></div></section>
      <section class="card"><div class="sec-head"><h3>Reuniões</h3><button class="btn sm" data-action="new-meeting" data-client="${id}">${icon("plus", 14)} Agendar</button></div><div id="cli-meetings"></div></section>
      <section class="card"><div class="sec-head"><h3>Tarefas</h3><button class="btn sm" data-action="new-task" data-client="${id}">${icon("plus", 14)} Tarefa</button></div><div id="cli-tasks"></div></section>
    </div>
  </div>`;
}
function renderDetail(id) {
  const c = S.clients.find((x) => x.id === id);
  if (!c) {
    $("#cli-head").innerHTML = S.loaded.clients ? `<p class="muted">Cliente não encontrado (pode ter sido excluído).</p>` : `<div class="spinner sm"></div>`;
    return;
  }
  const st = clientStats(id);
  $("#cli-head").innerHTML = `
    <div class="dh-main">
      ${clientAvatar(c, "xl")}
      <div>
        <h2>${esc(c.name)}</h2>
        <p class="muted">${esc([c.contactName, c.source ? "Origem: " + c.source : "", c.startDate ? "Cliente desde " + fmtDay(c.startDate) : ""].filter(Boolean).join(" · "))}</p>
        <div class="row gap wrap mt-s">
          <select class="status-select cs-${c.status}" data-change="cli-status">${optionList(pairs(CLIENT_STATUS), c.status, (x) => x[0], (x) => x[1])}</select>
        </div>
      </div>
    </div>
    <div class="dh-actions">
      ${c.phone ? `<a class="btn wa" href="${waLink(c.phone)}" target="_blank" rel="noopener">${icon("whatsapp", 16)} WhatsApp</a><a class="btn" href="tel:${esc(c.phone)}">${icon("phone", 16)} Ligar</a>` : ""}
      ${c.email ? `<a class="btn" href="mailto:${esc(c.email)}">${icon("mail", 16)} E-mail</a>` : ""}
      ${c.address ? `<a class="btn" href="${mapsLink(c.address)}" target="_blank" rel="noopener">${icon("pin", 16)} Mapa</a>` : ""}
      <button class="btn" data-action="edit-client">${icon("edit", 16)} Editar</button>
      <button class="icon-btn danger-hover" data-action="delete-client" title="Excluir cliente">${icon("trash", 18)}</button>
    </div>`;

  $("#cli-money").innerHTML =
    kpi("Total investido", money(st.total), `${st.count} pagamento${st.count === 1 ? "" : "s"}`, "accent", "euro") +
    kpi("Em aberto", money(st.open), "a receber", st.open ? "warn" : "", "clock") +
    kpi("Ticket médio", money(st.ticket), "por pagamento", "", "trend") +
    kpi("Receita mensal", money(clientMrr(id)), "assinaturas ativas", "", "repeat");

  // produtos
  const prods = S.products.filter((p) => p.clientId === id).sort((a, b) => (a.status === "cancelado") - (b.status === "cancelado"));
  $("#cli-products").innerHTML = prods.length ? prods.map((p) => {
    const due = ["ativo", "teste"].includes(p.status) ? nextDue(p) : null;
    return `
    <div class="product ${p.status}">
      <div class="product-main">
        <strong>${esc(p.name)}</strong>
        <span class="muted small">${esc(p.type || "")}${p.startDate ? " · contratado em " + fmtDay(p.startDate) : ""}</span>
        <div class="row gap wrap mt-s">${badge(PRODUCT_STATUS[p.status] || p.status, "ps-" + p.status)}${badge(RECURRENCE[p.recurrence] || "", "")}${due ? `<span class="muted small">${icon("calendar", 13)} ${p.recurrence === "unico" ? "Vence" : "Renova"} em ${fmtDay(due)}</span>` : ""}${dueBadge(due)}</div>
      </div>
      <div class="product-value"><strong>${money(p.value)}</strong><span class="muted small">${p.recurrence === "mensal" ? "/mês" : p.recurrence === "anual" ? "/ano" : ""}</span></div>
      <div class="product-actions">
        <button class="icon-btn sm" data-action="edit-product" data-pid="${p.id}" title="Editar">${icon("edit", 15)}</button>
        <button class="icon-btn sm" data-action="delete-product" data-pid="${p.id}" title="Excluir">${icon("trash", 15)}</button>
      </div>
    </div>`;
  }).join("") : `<p class="muted small">Nenhum produto ou serviço cadastrado. Ex.: sistema de gestão, site, manutenção mensal.</p>`;

  // dados
  const info = [
    ["user", "Contato", c.contactName], ["phone", "Telefone", c.phone], ["mail", "E-mail", c.email],
    ["pin", "Endereço", c.address ? `<a href="${mapsLink(c.address)}" target="_blank" rel="noopener">${esc(c.address)}</a>` : "", true],
    ["file", "NIF/CIF/DNI", c.taxId], ["calendar", "Início", fmtDay(c.startDate)], ["trend", "Origem", c.source],
  ].filter((x) => x[2]);
  $("#cli-info").innerHTML = `<dl class="info">${info.map(([ic, k, v, raw]) => `<dt>${icon(ic, 14)} ${k}</dt><dd>${raw ? v : esc(v)}</dd>`).join("")}</dl>
    ${c.notes ? `<div class="notes"><h4>Observações</h4><p>${richText(c.notes)}</p></div>` : ""}
    ${!info.length && !c.notes ? `<p class="muted small">Sem dados. Clique em Editar para completar.</p>` : ""}`;

  // gráfico: pagamentos recebidos por mês (12 meses)
  const months = lastMonths(12);
  const paidBy = Object.fromEntries(months.map((m) => [m, 0]));
  st.tx.filter((t) => t.status === "pago").forEach((t) => { const m = (t.paidAt || t.date || "").slice(0, 7); if (m in paidBy) paidBy[m] += +t.amount || 0; });
  $("#cli-chart").innerHTML = st.count
    ? barChart({ labels: months.map(monthLabel), sets: [{ name: "Pago", values: months.map((m) => paidBy[m]), cls: "s1" }], height: 230, width: 480 })
    : `<p class="muted small">Os pagamentos marcados como pagos aparecem aqui.</p>`;

  // lançamentos
  const tx = [...st.tx].sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 12);
  $("#cli-tx").innerHTML = tx.length ? `<div class="tx-list compact">${tx.map((t) => txRow(t, { compact: true })).join("")}</div>` : `<p class="muted small">Nenhuma cobrança ainda.</p>`;

  // arquivos
  $("#cli-files").innerHTML = D.files.length
    ? D.files.map((f) => fileTile({ ...f, docType: DOC_TYPES[f.docType] || "" }, `data-action="cli-remove-file" data-fid="${f.id}"`)).join("")
    : `<p class="muted small">Contratos, propostas e comprovantes ficam aqui.</p>`;

  // reuniões
  const meets = S.meetings.filter((m) => m.clientId === id).sort((a, b) => (b.start || "").localeCompare(a.start || "")).slice(0, 6);
  $("#cli-meetings").innerHTML = meets.length ? meets.map((m) => `
    <div class="mini-row"><span class="muted small">${fmtDay(m.start)}</span><strong>${esc(m.title)}</strong>${badge(m.status === "realizada" ? "Realizada" : m.status === "cancelada" ? "Cancelada" : "Agendada", m.status === "realizada" ? "tone-ok" : "")}</div>`).join("")
    : `<p class="muted small">Nenhuma reunião com este cliente.</p>`;

  // tarefas
  const tasks = S.tasks.filter((t) => t.clientId === id);
  $("#cli-tasks").innerHTML = tasks.length ? tasks.map((t) => taskRow(t, false)).join("") : `<p class="muted small">Nenhuma tarefa ligada a este cliente.</p>`;

  // linha do tempo
  $("#cli-history").innerHTML = D.history.length ? D.history.map((h) => {
    const [label, ic] = HISTORY_TYPES[h.type] || HISTORY_TYPES.nota;
    return `
    <div class="tl-item t-${h.type}">
      <span class="tl-dot">${icon(ic, 14)}</span>
      <div class="tl-body">
        <div class="tl-head"><strong>${esc(label)}</strong><span class="muted small">${fmtDate(h.at, true)} · ${esc(h.authorName || "")}</span>
          ${h.authorUid === uid() && ["nota", "trabalho", "reuniao", "mensagem", "pagamento"].includes(h.type) && !h.auto ? `<button class="link-btn small muted" data-action="cli-del-history" data-hid="${h.id}">apagar</button>` : ""}</div>
        <div>${richText(h.text)}${h.amount ? ` <strong>${money(h.amount)}</strong>` : ""}</div>
        ${h.photo?.url ? `<a href="${esc(h.photo.url)}" target="_blank" rel="noopener"><img class="tl-photo" src="${esc(h.photo.url)}" alt="" loading="lazy"></a>` : ""}
      </div>
    </div>`;
  }).join("") : `<p class="muted small">Tudo o que acontecer com este cliente fica registrado aqui.</p>`;
}

export default {
  id: "clientes", title: "Clientes", icon: "clientes",
  mount(id) { return id ? detailShell(id) : listShell(); },
  render(id) { id ? renderDetail(id) : renderList(); },
  unmount() { D.unsubs.forEach((u) => u()); D.unsubs = []; D.id = null; },
};

// ---------- Formulários ----------
function clientForm(c = {}) {
  openForm({
    title: c.id ? "Editar cliente" : "Novo cliente", submit: c.id ? "Salvar" : "Cadastrar", wide: true,
    fields: [
      { name: "name", label: "Nome / empresa", required: true, value: c.name, full: true },
      { name: "contactName", label: "Pessoa de contato", value: c.contactName },
      { name: "phone", label: "Telefone / WhatsApp", type: "tel", value: c.phone, placeholder: "+34 600 000 000" },
      { name: "email", label: "E-mail", type: "email", value: c.email },
      { name: "taxId", label: "NIF / CIF / DNI", value: c.taxId },
      { name: "address", label: "Endereço (abre no Google Maps)", value: c.address, full: true },
      { name: "status", label: "Status", type: "select", options: pairs(CLIENT_STATUS), value: c.status || "prospecto" },
      { name: "source", label: "Origem do cliente", type: "select", options: [["", "—"], ...SOURCES.map((s) => [s, s])], value: c.source || "" },
      { name: "startDate", label: "Data de início", type: "date", value: c.startDate || todayStr() },
      { name: "logo", label: c.logoUrl ? "Trocar foto ou logo" : "Foto ou logo (opcional)", type: "file", accept: "image/*" },
      { name: "notes", label: "Observações", type: "textarea", value: c.notes },
    ],
    onSubmit: async (v) => {
      const logo = v.logo; delete v.logo;
      let id = c.id;
      if (id) {
        await updateDoc(doc(db, "clients", id), { ...v, updatedAt: serverTimestamp() });
        if (c.status !== v.status) addHistory(id, { type: "alteracao", text: `Status alterado: ${CLIENT_STATUS[c.status] || "—"} → ${CLIENT_STATUS[v.status]}` });
      } else {
        const r = await addDoc(collection(db, "clients"), { ...v, createdBy: uid(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        id = r.id;
        addHistory(id, { type: "alteracao", text: "Cliente cadastrado na plataforma." });
        location.hash = "#/clientes/" + id;
      }
      if (logo) {
        const meta = await uploadWithToast(logo, `clients/${id}/logo`);
        if (meta) {
          if (c.logoPath) removeStored(c.logoPath);
          await updateDoc(doc(db, "clients", id), { logoUrl: meta.url, logoPath: meta.path });
        }
      }
      toast(c.id ? "Cliente atualizado." : "Cliente cadastrado!");
    },
  });
}

function productForm(p = {}) {
  const cid = p.clientId || D.id;
  openForm({
    title: p.id ? "Editar produto/serviço" : "Novo produto/serviço", wide: true,
    fields: [
      { name: "name", label: "Nome", required: true, value: p.name, placeholder: "Ex.: Sistema de gestão de pedidos" },
      { name: "type", label: "Tipo", type: "select", options: PRODUCT_TYPES.map((x) => [x, x]), value: p.type || PRODUCT_TYPES[0] },
      { name: "value", label: "Valor (€)", type: "money", value: p.value ?? "", required: true },
      { name: "recurrence", label: "Recorrência", type: "select", options: pairs(RECURRENCE), value: p.recurrence || "mensal" },
      { name: "startDate", label: "Data de contratação", type: "date", value: p.startDate || todayStr() },
      { name: "status", label: "Status", type: "select", options: pairs(PRODUCT_STATUS), value: p.status || "ativo" },
      { name: "renewalDate", label: "Vencimento / renovação", type: "date", value: p.renewalDate || "", help: "Deixe vazio nos mensais/anuais: a data é calculada sozinha." },
      { name: "notes", label: "Observações", type: "textarea", rows: 2, value: p.notes },
      ...(!p.id ? [{ name: "launch", label: "Lançar cobrança no Faturamento agora (pagamento único)", type: "checkbox", value: true }] : []),
    ],
    onSubmit: async (v) => {
      const launch = v.launch; delete v.launch;
      v.value = Number(v.value) || 0;
      if (p.id) {
        await updateDoc(doc(db, "products", p.id), { ...v, updatedAt: serverTimestamp() });
        if (p.status !== v.status) addHistory(cid, { type: "produto", text: `${v.name}: status ${PRODUCT_STATUS[p.status]} → ${PRODUCT_STATUS[v.status]}` });
        else if (+p.value !== v.value) addHistory(cid, { type: "produto", text: `${v.name}: valor alterado de ${money(p.value)} para ${money(v.value)}` });
      } else {
        await addDoc(collection(db, "products"), { ...v, clientId: cid, createdBy: uid(), createdAt: serverTimestamp(), createdMonth: todayStr().slice(0, 7) });
        addHistory(cid, { type: "produto", text: `Novo produto/serviço: ${v.name} (${RECURRENCE[v.recurrence]})`, amount: v.value });
        if (launch && v.recurrence === "unico" && v.value > 0) {
          await addDoc(collection(db, "transactions"), {
            type: "receita", description: v.name, clientId: cid, category: "Venda de serviço", amount: v.value,
            date: v.startDate || todayStr(), dueDate: v.startDate || todayStr(), status: "pendente", method: "",
            createdBy: uid(), createdAt: serverTimestamp(),
          });
        }
      }
      toast("Produto salvo.");
    },
  });
}

Object.assign(actions, {
  "new-client": () => clientForm(),
  "edit-client": () => clientForm(S.clients.find((c) => c.id === D.id)),
  "delete-client": async () => {
    const c = S.clients.find((x) => x.id === D.id);
    if (!c || !confirm(`Excluir o cliente "${c.name}"?\n\nA ficha, os produtos, a linha do tempo e os documentos dele serão apagados. Os lançamentos do Faturamento continuam guardados.\n\nDica: se ele só parou de comprar, use o status "Encerrado".`)) return;
    try {
      const batch = writeBatch(db);
      const hist = await getDocs(collection(db, "clients", c.id, "history"));
      const files = await getDocs(collection(db, "clients", c.id, "files"));
      hist.forEach((d) => { batch.delete(d.ref); if (d.data().photo?.path) removeStored(d.data().photo.path); });
      files.forEach((d) => { batch.delete(d.ref); removeStored(d.data().path); });
      S.products.filter((p) => p.clientId === c.id).forEach((p) => batch.delete(doc(db, "products", p.id)));
      batch.delete(doc(db, "clients", c.id));
      await batch.commit();
      if (c.logoPath) removeStored(c.logoPath);
      location.hash = "#/clientes";
      toast("Cliente excluído.");
    } catch (err) { errH(err); }
  },
  "new-product": () => productForm(),
  "edit-product": (el) => productForm(S.products.find((p) => p.id === el.dataset.pid)),
  "delete-product": async (el) => {
    const p = S.products.find((x) => x.id === el.dataset.pid);
    if (!p || !confirm(`Excluir "${p.name}"?\n\nSe o cliente só cancelou, prefira mudar o status para "Cancelado" (mantém o histórico).`)) return;
    try { await deleteDoc(doc(db, "products", p.id)); addHistory(p.clientId, { type: "produto", text: `Produto/serviço removido: ${p.name}` }); } catch (err) { errH(err); }
  },
  "cli-new-tx": () => openTxForm({ type: "receita", clientId: D.id }),
  "cli-upload": () => {
    const cid = D.id;
    openForm({
      title: "Anexar documento", submit: "Enviar",
      fields: [
        { name: "file", label: "Arquivo (PDF, imagem… até 10 MB)", type: "file", required: true },
        { name: "docType", label: "Tipo", type: "select", options: pairs(DOC_TYPES), value: "contrato" },
        { name: "name", label: "Nome (opcional)", placeholder: "Ex.: Contrato manutenção 2027" },
      ],
      onSubmit: async (v, form) => {
        if (!v.file) { form.querySelector("[data-msg]").textContent = "Escolha um arquivo."; return false; }
        const meta = await uploadWithToast(v.file, `clients/${cid}/files`);
        if (!meta) return false;
        const name = v.name || meta.name;
        await addDoc(collection(db, "clients", cid, "files"), { ...meta, name, docType: v.docType, by: S.member.name, createdAt: serverTimestamp() });
        addHistory(cid, { type: "contrato", text: `${DOC_TYPES[v.docType]} anexado: ${name}` });
      },
    });
  },
  "cli-remove-file": async (el) => {
    const f = D.files.find((x) => x.id === el.dataset.fid);
    if (!f || !confirm(`Remover "${f.name}"?`)) return;
    try { await deleteDoc(doc(db, "clients", D.id, "files", f.id)); removeStored(f.path); } catch (err) { errH(err); }
  },
  "cli-del-history": async (el) => {
    if (!confirm("Apagar este registro da linha do tempo?")) return;
    const h = D.history.find((x) => x.id === el.dataset.hid);
    try { await deleteDoc(doc(db, "clients", D.id, "history", h.id)); if (h?.photo?.path) removeStored(h.photo.path); } catch (err) { errH(err); }
  },
});
Object.assign(inputs, { "cli-q": (el) => { F.q = el.value; scheduleRender(); } });
Object.assign(changes, {
  "cli-filter": (el) => { F[el.dataset.key] = el.value; scheduleRender(); },
  "cli-status": async (el) => {
    const c = S.clients.find((x) => x.id === D.id);
    try {
      await updateDoc(doc(db, "clients", c.id), { status: el.value, updatedAt: serverTimestamp() });
      addHistory(c.id, { type: "alteracao", text: `Status alterado: ${CLIENT_STATUS[c.status] || "—"} → ${CLIENT_STATUS[el.value]}` });
    } catch (err) { errH(err); }
  },
  "cli-photo-pick": (el) => {
    const lab = el.closest("label").querySelector("[data-photo-label]");
    lab.textContent = el.files[0] ? el.files[0].name.slice(0, 18) : "Foto (opcional)";
  },
});
Object.assign(forms, {
  "cli-history": async (f) => {
    const text = f.text.value.trim();
    const file = f.photo.files[0];
    if (!text && !file) return;
    const cid = D.id, type = f.type.value;
    f.querySelector("button.primary").disabled = true;
    let photo = null;
    if (file) photo = await uploadWithToast(file, `clients/${cid}/history`);
    if (!file || photo) {
      await addHistory(cid, { type, text: text || "(foto)", photo });
      f.reset();
      f.querySelector("[data-photo-label]").textContent = "Foto (opcional)";
    }
    f.querySelector("button.primary").disabled = false;
  },
});
