// =============================================================
//  FATURAMENTO: receitas e despesas, recorrências automáticas,
//  visão do mês e ligação com o histórico dos clientes.
//  Coleção: transactions
// =============================================================
import {
  db, doc, addDoc, setDoc, updateDoc, deleteDoc, collection, serverTimestamp, runTransaction, arrayUnion
} from "../firebase.js";
import {
  S, actions, changes, inputs, $, esc, icon, toast, errH, uid, money, fmtDay, todayStr, monthKey, addMonths,
  monthLabel, monthLong, lastMonths, optionList, openForm, scheduleRender, uploadWithToast, removeStored,
  clientName, monthTotals, isOverdue, txStatus, kpi, badge, barChart
} from "../core.js";
import { addHistory } from "./clientes.js";

export const CATEGORIES = {
  receita: ["Venda de serviço", "Assinatura / mensalidade", "Manutenção", "Outras receitas"],
  despesa: ["Ferramentas e software", "Hospedagem e domínios", "Marketing", "Equipamentos", "Transporte", "Impostos e taxas", "Outras despesas"],
};
const METHODS = ["", "Transferência", "Bizum", "Dinheiro", "Cartão", "PayPal", "Outro"];
const STATUS_LABEL = { pago: "Pago", pendente: "Pendente", vencido: "Vencido" };
const F = { month: monthKey(), type: "", status: "", q: "", overdueAll: false };

// ---------- Recorrências: gera as cobranças mensais/anuais das assinaturas ativas ----------
let generating = false;
/**
 * Roda sempre que produtos ou lançamentos mudam. Para cada assinatura ativa, cria o
 * lançamento do mês (id fixo "rec_<produto>_<aaaa-mm>"), só se ainda não existir.
 * Começa no mês em que o produto foi cadastrado (não cria meses antigos).
 */
export async function generateRecurring() {
  if (generating || !S.loaded.products || !S.loaded.transactions || !S.member) return;
  const have = new Set(S.transactions.map((t) => t.id));
  const now = monthKey();
  const todo = [];
  for (const p of S.products) {
    if (p.status !== "ativo" || !["mensal", "anual"].includes(p.recurrence) || !(+p.value > 0) || !p.startDate) continue;
    let ym = p.startDate.slice(0, 7);
    if (p.createdMonth && p.createdMonth > ym) ym = p.createdMonth;
    const day = String(Math.min(28, Number(p.startDate.slice(8, 10)) || 1)).padStart(2, "0");
    for (let guard = 0; ym <= now && guard < 60; ym = addMonths(ym, 1), guard++) {
      if (p.recurrence === "anual" && ym.slice(5) !== p.startDate.slice(5, 7)) continue;
      const id = `rec_${p.id}_${ym}`;
      if (have.has(id) || (p.skipMonths || []).includes(ym)) continue;
      todo.push({ id, p, ym, date: `${ym}-${day}` });
    }
  }
  if (!todo.length) return;
  generating = true;
  try {
    for (const { id, p, ym, date } of todo) {
      const ref = doc(db, "transactions", id);
      await runTransaction(db, async (tr) => {
        const snap = await tr.get(ref);
        if (snap.exists()) return; // outra pessoa já criou
        tr.set(ref, {
          type: "receita", description: `${p.name} — ${monthLong(ym)}`, clientId: p.clientId, productId: p.id,
          category: "Assinatura / mensalidade", amount: +p.value, date, dueDate: date, status: "pendente",
          method: "", recurring: true, recMonth: ym, createdBy: "auto", createdAt: serverTimestamp(),
        });
      });
    }
  } catch (err) { console.warn("Recorrências:", err); }
  generating = false;
}

// ---------- Linha de lançamento (usada aqui e na ficha do cliente) ----------
export function txRow(t, { compact = false } = {}) {
  const st = txStatus(t);
  const cli = t.clientId ? clientName(t.clientId) : "";
  return `
  <div class="tx ${t.type} st-${st}">
    <button class="tx-check ${t.status === "pago" ? "on" : ""}" data-action="tx-toggle-paid" data-tid="${t.id}" title="${t.status === "pago" ? "Desmarcar pagamento" : "Marcar como pago"}">${icon("check", 14)}</button>
    <div class="tx-main">
      <strong>${esc(t.description)}</strong>
      <span class="muted small">
        ${fmtDay(t.date)}${t.dueDate && t.status !== "pago" ? ` · vence ${fmtDay(t.dueDate)}` : ""}${t.status === "pago" && t.paidAt ? ` · pago em ${fmtDay(t.paidAt)}` : ""}
        ${!compact && cli ? ` · <a href="#/clientes/${t.clientId}">${esc(cli)}</a>` : ""}
        ${!compact && t.category ? ` · ${esc(t.category)}` : ""}${t.method ? ` · ${esc(t.method)}` : ""}
        ${t.recurring ? ` · ${icon("repeat", 12)} recorrente` : ""}
      </span>
    </div>
    <div class="tx-right">
      <strong class="tx-amount">${t.type === "despesa" ? "−" : ""}${money(t.amount)}</strong>
      ${badge(STATUS_LABEL[st], "tx-" + st)}
    </div>
    <div class="tx-actions">
      ${t.attachment?.url ? `<a class="icon-btn sm" href="${esc(t.attachment.url)}" target="_blank" rel="noopener" title="Comprovante">${icon("clip", 15)}</a>` : ""}
      <button class="icon-btn sm" data-action="tx-edit" data-tid="${t.id}" title="Editar">${icon("edit", 15)}</button>
      <button class="icon-btn sm" data-action="tx-delete" data-tid="${t.id}" title="Excluir">${icon("trash", 15)}</button>
    </div>
  </div>`;
}

// ---------- Formulário de lançamento ----------
export function openTxForm(t = {}) {
  const isNew = !t.id;
  const type = t.type || "receita";
  const cats = [...CATEGORIES.receita, ...CATEGORIES.despesa];
  openForm({
    title: isNew ? (type === "despesa" ? "Nova despesa" : "Nova receita") : "Editar lançamento", wide: true,
    fields: [
      { name: "type", label: "Tipo", type: "select", options: [["receita", "Receita (entrada)"], ["despesa", "Despesa (saída)"]], value: type },
      { name: "amount", label: "Valor (€)", type: "money", required: true, value: t.amount ?? "" },
      { name: "description", label: "Descrição", required: true, full: true, value: t.description, placeholder: "Ex.: Site institucional — 50% inicial" },
      { name: "clientId", label: "Cliente (receitas)", type: "select", options: [["", "— Nenhum —"], ...S.clients.map((c) => [c.id, c.name])], value: t.clientId || "" },
      { name: "category", label: "Categoria", type: "select", options: cats.map((c) => [c, c]), value: t.category || CATEGORIES[type][0] },
      { name: "date", label: "Data (mês de referência)", type: "date", value: t.date || todayStr() },
      { name: "dueDate", label: "Vencimento", type: "date", value: t.dueDate || t.date || todayStr() },
      { name: "status", label: "Status", type: "select", options: [["pendente", "Pendente"], ["pago", "Pago"]], value: t.status || "pendente" },
      { name: "method", label: "Forma de pagamento", type: "select", options: METHODS.map((m) => [m, m || "—"]), value: t.method || "" },
      { name: "file", label: t.attachment ? "Trocar comprovante/fatura" : "Comprovante ou fatura (opcional)", type: "file" },
      { name: "notes", label: "Observações", type: "textarea", rows: 2, value: t.notes },
    ],
    onSubmit: async (v) => {
      const file = v.file; delete v.file;
      v.amount = Number(v.amount) || 0;
      if (v.type === "despesa") v.clientId = "";
      const becamePaid = v.status === "pago" && t.status !== "pago";
      if (becamePaid) v.paidAt = todayStr();
      if (v.status !== "pago") v.paidAt = null;
      let id = t.id;
      if (isNew) {
        const r = await addDoc(collection(db, "transactions"), { ...v, createdBy: uid(), createdAt: serverTimestamp() });
        id = r.id;
      } else {
        await updateDoc(doc(db, "transactions", id), { ...v, updatedAt: serverTimestamp() });
      }
      if (file) {
        const meta = await uploadWithToast(file, `finance/${id}`);
        if (meta) {
          if (t.attachment?.path) removeStored(t.attachment.path);
          await updateDoc(doc(db, "transactions", id), { attachment: meta });
        }
      }
      if (becamePaid && v.type === "receita" && v.clientId) addHistory(v.clientId, { type: "pagamento", text: `Pagamento recebido: ${v.description}`, amount: v.amount });
      toast(isNew ? "Lançamento criado." : "Lançamento atualizado.");
    },
  });
}

/** Marca/desmarca como pago e registra no histórico do cliente. */
async function togglePaid(t) {
  if (t.status === "pago") {
    if (!confirm(`Desmarcar o pagamento de "${t.description}"?`)) return;
    await updateDoc(doc(db, "transactions", t.id), { status: "pendente", paidAt: null });
    if (t.type === "receita" && t.clientId) addHistory(t.clientId, { type: "alteracao", text: `Pagamento desmarcado: ${t.description}` });
  } else {
    await updateDoc(doc(db, "transactions", t.id), { status: "pago", paidAt: todayStr() });
    if (t.type === "receita" && t.clientId) addHistory(t.clientId, { type: "pagamento", text: `Pagamento recebido: ${t.description}`, amount: +t.amount });
    toast("Marcado como pago ✓");
  }
}

// ---------- Tela ----------
export default {
  id: "faturamento", title: "Faturamento", icon: "faturamento",
  mount() {
    return `
    <div class="page-head">
      <div class="month-nav">
        <button class="icon-btn" data-action="fin-month" data-step="-1" title="Mês anterior">${icon("back", 18)}</button>
        <h2 id="fin-month-label"></h2>
        <button class="icon-btn" data-action="fin-month" data-step="1" title="Próximo mês">${icon("right", 18)}</button>
        <button class="btn sm ghost" data-action="fin-month" data-step="0">Hoje</button>
      </div>
      <div class="row gap">
        <button class="btn" data-action="fin-new" data-type="despesa">${icon("plus", 16)} Despesa</button>
        <button class="btn primary" data-action="fin-new" data-type="receita">${icon("plus", 16)} Receita</button>
      </div>
    </div>
    <div id="fin-alert"></div>
    <div class="kpis five" id="fin-kpis"></div>
    <section class="card"><div class="sec-head"><h3>Últimos 6 meses</h3></div><div id="fin-chart"></div></section>
    <div class="toolbar mt">
      <label class="search">${icon("search", 16)}<input type="search" data-input="fin-q" placeholder="Buscar lançamentos…" value="${esc(F.q)}"></label>
      <select data-change="fin-filter" data-key="type">${optionList([["", "Receitas e despesas"], ["receita", "Só receitas"], ["despesa", "Só despesas"]], F.type, (x) => x[0], (x) => x[1])}</select>
      <select data-change="fin-filter" data-key="status">${optionList([["", "Todos os status"], ["pago", "Pagos"], ["pendente", "Pendentes"], ["vencido", "Vencidos"]], F.status, (x) => x[0], (x) => x[1])}</select>
    </div>
    <div id="fin-list" class="card list-card tx-list"></div>
    <p class="muted small mt">${icon("repeat", 13)} As assinaturas mensais/anuais ativas dos clientes geram a cobrança de cada mês automaticamente, quando alguém abre a plataforma.</p>`;
  },
  render() {
    $("#fin-month-label").textContent = monthLong(F.month).replace(/^./, (c) => c.toUpperCase());
    const tot = monthTotals(F.month);
    $("#fin-kpis").innerHTML =
      kpi("Faturado", money(tot.faturado), "receitas do mês", "", "trend") +
      kpi("Recebido", money(tot.recebido), tot.faturado ? `${Math.round((tot.recebido / tot.faturado) * 100)}% do faturado` : "—", "good", "check") +
      kpi("A receber", money(tot.aReceber), "pendentes do mês", tot.aReceber ? "warn" : "", "clock") +
      kpi("Despesas", money(tot.despesas), "saídas do mês", "", "faturamento") +
      kpi("Lucro", money(tot.lucro), "faturado − despesas", tot.lucro >= 0 ? "accent" : "bad", "euro");

    const overdue = S.transactions.filter((t) => t.type === "receita" && isOverdue(t));
    $("#fin-alert").innerHTML = overdue.length ? `
      <div class="alert bad">${icon("alert", 18)}<div><strong>${overdue.length} cobrança${overdue.length > 1 ? "s" : ""} vencida${overdue.length > 1 ? "s" : ""}</strong> somando ${money(overdue.reduce((s, t) => s + (+t.amount || 0), 0))}.</div>
      <button class="btn sm" data-action="fin-show-overdue">${F.overdueAll ? "Voltar ao mês" : "Ver vencidas"}</button></div>` : "";

    const months = lastMonths(6, F.month);
    const totals = months.map(monthTotals);
    $("#fin-chart").innerHTML = barChart({
      labels: months.map(monthLabel),
      sets: [{ name: "Receitas", values: totals.map((x) => x.faturado), cls: "s1" }, { name: "Despesas", values: totals.map((x) => x.despesas), cls: "s2" }],
      width: 1000, height: 260,
    });

    const q = F.q.trim().toLowerCase();
    let list = F.overdueAll ? overdue : S.transactions.filter((t) => (t.date || "").startsWith(F.month));
    list = list.filter((t) => (!F.type || t.type === F.type) && (!F.status || txStatus(t) === F.status) &&
      (!q || [t.description, t.category, clientName(t.clientId), t.method].join(" ").toLowerCase().includes(q)));
    list.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    $("#fin-list").innerHTML = list.length ? list.map((t) => txRow(t)).join("")
      : `<div class="empty"><p class="muted">${F.overdueAll ? "Nenhuma cobrança vencida." : "Nenhum lançamento neste mês."}</p></div>`;
  },
};

Object.assign(actions, {
  "fin-month": (el) => {
    const step = Number(el.dataset.step);
    F.month = step === 0 ? monthKey() : addMonths(F.month, step);
    F.overdueAll = false;
    scheduleRender();
  },
  "fin-show-overdue": () => { F.overdueAll = !F.overdueAll; scheduleRender(); },
  "fin-new": (el) => openTxForm({ type: el.dataset.type, date: F.month === monthKey() ? todayStr() : F.month + "-01" }),
  "tx-edit": (el) => openTxForm(S.transactions.find((t) => t.id === el.dataset.tid)),
  "tx-toggle-paid": async (el) => {
    const t = S.transactions.find((x) => x.id === el.dataset.tid);
    if (t) try { await togglePaid(t); } catch (err) { errH(err); }
  },
  "tx-delete": async (el) => {
    const t = S.transactions.find((x) => x.id === el.dataset.tid);
    if (!t || !confirm(`Excluir o lançamento "${t.description}" (${money(t.amount)})?`)) return;
    try {
      await deleteDoc(doc(db, "transactions", t.id));
      if (t.attachment?.path) removeStored(t.attachment.path);
      // cobrança automática apagada: não gerar de novo neste mês
      if (t.recurring && t.productId && t.recMonth) await updateDoc(doc(db, "products", t.productId), { skipMonths: arrayUnion(t.recMonth) }).catch(() => {});
      toast("Lançamento excluído.");
    } catch (err) { errH(err); }
  },
});
Object.assign(changes, { "fin-filter": (el) => { F[el.dataset.key] = el.value; scheduleRender(); } });
Object.assign(inputs, { "fin-q": (el) => { F.q = el.value; scheduleRender(); } });
