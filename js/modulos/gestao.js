// =============================================================
//  GESTÃO: metas da empresa, documentos internos e indicadores do ano.
//  Coleções: goals, companyDocs
// =============================================================
import { db, doc, addDoc, updateDoc, deleteDoc, collection, serverTimestamp } from "../firebase.js";
import {
  S, actions, $, esc, icon, toast, errH, uid, money, fmtDay, fmtDate, monthKey, lastMonths, monthLabel, openForm,
  uploadWithToast, removeStored, kpi, progress, barChart, pairs, monthTotals, clientStats, CLIENT_STATUS,
  GOAL_METRICS, goalCurrent, goalIsMoney, todayStr, daysUntil
} from "../core.js";
import { fileTile } from "./ideias.js";

const DOC_CATS = ["Modelo de contrato", "Proposta padrão", "Identidade visual / logo", "Documentos legais", "Apresentação", "Outro"];

export default {
  id: "gestao", title: "Gestão", icon: "gestao",
  mount() {
    return `
    <div class="page-head"><div><h2>Gestão da empresa</h2><p class="muted">Metas, documentos e números dos últimos 12 meses</p></div></div>
    <div class="kpis" id="g-kpis"></div>
    <div class="grid-2col">
      <section class="card"><div class="sec-head"><h3>Metas</h3><button class="btn sm" data-action="goal-new">${icon("plus", 14)} Nova meta</button></div><div id="g-goals"></div></section>
      <section class="card"><div class="sec-head"><h3>Clientes por status</h3></div><div id="g-status"></div>
        <h4 class="mt">Origem dos clientes</h4><div id="g-source"></div></section>
    </div>
    <section class="card mt"><div class="sec-head"><h3>Lucro mês a mês (12 meses)</h3></div><div id="g-chart"></div></section>
    <section class="card mt"><div class="sec-head"><h3>Documentos da empresa</h3><button class="btn sm" data-action="cdoc-new">${icon("upload", 14)} Adicionar</button></div><div id="g-docs"></div></section>`;
  },
  render() {
    const months = lastMonths(12);
    const totals = months.map(monthTotals);
    const fat = totals.reduce((s, t) => s + t.faturado, 0), des = totals.reduce((s, t) => s + t.despesas, 0);
    const paid = S.transactions.filter((t) => t.type === "receita" && t.status === "pago");
    const ticket = paid.length ? paid.reduce((s, t) => s + (+t.amount || 0), 0) / paid.length : 0;
    $("#g-kpis").innerHTML =
      kpi("Faturado (12 meses)", money(fat), "", "", "trend") +
      kpi("Despesas (12 meses)", money(des), "", "", "faturamento") +
      kpi("Lucro (12 meses)", money(fat - des), fat ? `margem ${Math.round(((fat - des) / fat) * 100)}%` : "", fat - des >= 0 ? "accent" : "bad", "euro") +
      kpi("Ticket médio", money(ticket), "por pagamento recebido", "", "clientes");

    $("#g-goals").innerHTML = S.goals.length ? S.goals.map((g) => {
      const cur = goalCurrent(g), pct = g.target ? (cur / g.target) * 100 : 0, f = goalIsMoney(g) ? money : (v) => Math.round(v * 100) / 100;
      const d = g.deadline ? daysUntil(g.deadline) : null;
      return `<div class="goal">
        <div class="row between"><strong>${esc(g.title)}</strong>
          <span class="row gap"><span class="goal-pct ${pct >= 100 ? "ok" : ""}">${Math.round(pct)}%</span>
          <button class="icon-btn sm" data-action="goal-edit" data-gid="${g.id}">${icon("edit", 14)}</button>
          <button class="icon-btn sm" data-action="goal-delete" data-gid="${g.id}">${icon("trash", 14)}</button></span></div>
        ${progress(pct)}
        <small class="muted">${f(cur)} de ${f(g.target)} · ${esc(GOAL_METRICS[g.metric] || "")}${g.deadline ? ` · prazo ${fmtDay(g.deadline)}${d < 0 ? " (vencido)" : ""}` : ""}</small>
      </div>`;
    }).join("") : `<p class="muted small">Nenhuma meta. Ex.: “10 clientes ativos”, “€3.000 de receita recorrente”.</p>`;

    const bars = (entries) => {
      const max = Math.max(1, ...entries.map((e) => e[1]));
      return entries.length ? entries.map(([k, v]) => `<div class="hbar"><span>${esc(k)}</span><div><i style="width:${(v / max) * 100}%"></i></div><strong>${v}</strong></div>`).join("") : `<p class="muted small">Sem clientes ainda.</p>`;
    };
    $("#g-status").innerHTML = bars(pairs(CLIENT_STATUS).map(([k, l]) => [l, S.clients.filter((c) => c.status === k).length]).filter((e) => e[1]));
    const src = {};
    S.clients.forEach((c) => { const k = c.source || "Não informado"; src[k] = (src[k] || 0) + 1; });
    $("#g-source").innerHTML = bars(Object.entries(src).sort((a, b) => b[1] - a[1]));

    $("#g-chart").innerHTML = barChart({ labels: months.map(monthLabel), sets: [{ name: "Lucro", values: totals.map((t) => Math.max(0, t.lucro)), cls: "s1" }], width: 1000, height: 260 }) +
      (totals.some((t) => t.lucro < 0) ? `<p class="muted small">Meses com prejuízo aparecem zerados no gráfico: ${months.filter((m, i) => totals[i].lucro < 0).map(monthLabel).join(", ")}.</p>` : "");

    $("#g-docs").innerHTML = S.companyDocs.length ? `<div class="files">${S.companyDocs.map((d) =>
      fileTile({ ...d, docType: d.category }, `data-action="cdoc-delete" data-did="${d.id}"`)).join("")}</div>`
      : `<p class="muted small">Modelos de contrato, proposta padrão, logo, documentos legais… (arquivo ou link do Google Drive).</p>`;
  },
};

function goalForm(g = {}) {
  openForm({
    title: g.id ? "Editar meta" : "Nova meta",
    fields: [
      { name: "title", label: "Meta", required: true, full: true, value: g.title, placeholder: "Ex.: Chegar a 10 clientes ativos" },
      { name: "metric", label: "Como medir", type: "select", options: pairs(GOAL_METRICS), value: g.metric || "clientes_ativos" },
      { name: "target", label: "Objetivo (número)", type: "number", required: true, value: g.target ?? "", step: "0.01" },
      { name: "current", label: "Valor atual (só para metas manuais)", type: "number", value: g.current ?? "", step: "0.01" },
      { name: "unit", label: "Unidade (metas manuais)", type: "select", options: [["", "Número"], ["€", "Euros (€)"]], value: g.unit || "" },
      { name: "deadline", label: "Prazo", type: "date", value: g.deadline || "" },
    ],
    onSubmit: async (v) => {
      v.target = Number(v.target) || 0; v.current = Number(v.current) || 0;
      if (g.id) await updateDoc(doc(db, "goals", g.id), { ...v, updatedAt: serverTimestamp() });
      else await addDoc(collection(db, "goals"), { ...v, createdBy: uid(), createdAt: serverTimestamp() });
      toast("Meta salva.");
    },
  });
}

Object.assign(actions, {
  "goal-new": () => goalForm(),
  "goal-edit": (el) => goalForm(S.goals.find((g) => g.id === el.dataset.gid)),
  "goal-delete": async (el) => {
    const g = S.goals.find((x) => x.id === el.dataset.gid);
    if (g && confirm(`Excluir a meta "${g.title}"?`)) deleteDoc(doc(db, "goals", g.id)).catch(errH);
  },
  "cdoc-new": () => openForm({
    title: "Documento da empresa", submit: "Adicionar",
    fields: [
      { name: "name", label: "Nome", placeholder: "Ex.: Modelo de contrato de manutenção", full: true },
      { name: "category", label: "Categoria", type: "select", options: DOC_CATS.map((c) => [c, c]) },
      { name: "file", label: "Arquivo (até 10 MB)", type: "file" },
      { name: "url", label: "…ou link (Google Drive, Canva…)", type: "url", placeholder: "https://", full: true },
    ],
    onSubmit: async (v, form) => {
      let meta = null;
      if (v.file) { meta = await uploadWithToast(v.file, "company"); if (!meta) return false; }
      else if (!v.url) { form.querySelector("[data-msg]").textContent = "Escolha um arquivo ou cole um link."; return false; }
      await addDoc(collection(db, "companyDocs"), {
        ...(meta || { url: v.url, type: "link" }), name: v.name || meta?.name || v.url, category: v.category,
        by: S.member.name, createdAt: serverTimestamp(),
      });
      toast("Documento adicionado.");
    },
  }),
  "cdoc-delete": async (el) => {
    const d = S.companyDocs.find((x) => x.id === el.dataset.did);
    if (!d || !confirm(`Remover "${d.name}"?`)) return;
    try { await deleteDoc(doc(db, "companyDocs", d.id)); removeStored(d.path); } catch (err) { errH(err); }
  },
});
