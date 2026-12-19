// =============================================================
//  PAINEL: a empresa num olhar só
// =============================================================
import {
  S, $, esc, icon, uid, money, fmtDay, todayStr, monthKey, lastMonths, monthLabel, kpi, badge, barChart, progress,
  mrr, monthTotals, isOverdue, productAlerts, dueBadge, clientName, goalCurrent, goalIsMoney
} from "../core.js";
import { taskRow } from "./tarefas.js";
import { statusLabel } from "./ideias.js";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
}

export default {
  id: "painel", title: "Painel", icon: "painel",
  mount() {
    const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
    return `
    <div class="page-head hero">
      <div><h2>${greeting()}, ${esc((S.member?.name || "").split(" ")[0])} 👋</h2><p class="muted">${esc(today.replace(/^./, (c) => c.toUpperCase()))} · visão geral da Mazetti &amp; Tilp</p></div>
      <div class="row gap wrap">
        <button class="btn" data-action="new-task">${icon("plus", 16)} Tarefa</button>
        <button class="btn" data-action="new-meeting">${icon("calendar", 16)} Reunião</button>
        <button class="btn primary" data-action="new-client">${icon("plus", 16)} Cliente</button>
      </div>
    </div>
    <div class="kpis six" id="p-kpis"></div>
    <div class="dash-grid">
      <section class="card span-2"><div class="sec-head"><h3>Receitas e despesas</h3><a class="link-btn small" href="#/faturamento">Faturamento ${icon("right", 14)}</a></div><div id="p-chart"></div></section>
      <section class="card"><div class="sec-head"><h3>Vencimentos e cobranças</h3></div><div id="p-due"></div></section>
      <section class="card"><div class="sec-head"><h3>Próximas reuniões</h3><a class="link-btn small" href="#/reunioes">Sala ${icon("right", 14)}</a></div><div id="p-meet"></div></section>
      <section class="card"><div class="sec-head"><h3>Minhas tarefas</h3><a class="link-btn small" href="#/tarefas">Todas ${icon("right", 14)}</a></div><div id="p-tasks"></div></section>
      <section class="card"><div class="sec-head"><h3>Metas</h3><a class="link-btn small" href="#/gestao">Gestão ${icon("right", 14)}</a></div><div id="p-goals"></div></section>
      <section class="card span-2"><div class="sec-head"><h3>Ideias em execução</h3><a class="link-btn small" href="#/ideias">Ideias ${icon("right", 14)}</a></div><div id="p-ideas"></div></section>
    </div>`;
  },
  render() {
    const ym = monthKey(), tot = monthTotals(ym);
    const receber = S.transactions.filter((t) => t.type === "receita" && t.status !== "pago").reduce((s, t) => s + (+t.amount || 0), 0);
    const pend = S.tasks.filter((t) => !t.done), late = pend.filter((t) => t.dueDate && t.dueDate < todayStr());
    const exec = S.ideas.filter((i) => i.status === "execucao");
    $("#p-kpis").innerHTML =
      kpi("Clientes ativos", S.clients.filter((c) => c.status === "ativo").length, `${S.clients.filter((c) => ["prospecto", "negociacao"].includes(c.status)).length} em prospecção/negociação`, "", "clientes") +
      kpi("Receita recorrente", money(mrr()), "por mês", "accent", "repeat") +
      kpi("Faturado no mês", money(tot.faturado), `recebido ${money(tot.recebido)}`, "", "trend") +
      kpi("A receber", money(receber), "total pendente", receber ? "warn" : "", "clock") +
      kpi("Tarefas pendentes", pend.length, late.length ? `<span class="txt-bad">${late.length} atrasada${late.length > 1 ? "s" : ""}</span>` : "nenhuma atrasada", late.length ? "bad" : "", "tarefas") +
      kpi("Ideias em execução", exec.length, `${S.ideas.filter((i) => ["nova", "discussao"].includes(i.status)).length} em discussão`, "", "ideias");

    const months = lastMonths(6);
    const totals = months.map(monthTotals);
    $("#p-chart").innerHTML = barChart({
      labels: months.map(monthLabel),
      sets: [{ name: "Receitas", values: totals.map((x) => x.faturado), cls: "s1" }, { name: "Despesas", values: totals.map((x) => x.despesas), cls: "s2" }],
    });

    const overdue = S.transactions.filter((t) => t.type === "receita" && isOverdue(t)).slice(0, 5);
    const soon = S.transactions.filter((t) => t.type === "receita" && t.status !== "pago" && !isOverdue(t) && t.dueDate && t.dueDate <= addDaysStr(7)).slice(0, 5);
    const prods = productAlerts(30).slice(0, 6);
    const rows = [
      ...overdue.map((t) => `<a class="mini-row" href="#/faturamento"><span class="dot bad"></span><span class="grow">${esc(t.description)}<small class="muted block">${esc(clientName(t.clientId))}</small></span><strong>${money(t.amount)}</strong>${badge("Vencida", "tx-vencido")}</a>`),
      ...soon.map((t) => `<a class="mini-row" href="#/faturamento"><span class="dot warn"></span><span class="grow">${esc(t.description)}<small class="muted block">vence ${fmtDay(t.dueDate)}</small></span><strong>${money(t.amount)}</strong></a>`),
      ...prods.map(({ p, due }) => `<a class="mini-row" href="#/clientes/${p.clientId}"><span class="dot info"></span><span class="grow">${esc(p.name)}<small class="muted block">${esc(clientName(p.clientId))} · ${fmtDay(due)}</small></span>${dueBadge(due)}</a>`),
    ];
    $("#p-due").innerHTML = rows.length ? rows.join("") : `<p class="muted small">Nada vencendo. Tudo em dia ✓</p>`;

    const upcoming = S.meetings.filter((m) => m.status === "agendada" && (m.start || "") >= todayStr()).slice(0, 5);
    $("#p-meet").innerHTML = upcoming.length ? upcoming.map((m) => `
      <a class="mini-row" href="#/reunioes"><span class="date-pill">${fmtDay(m.start).slice(0, 5)}</span><span class="grow">${esc(m.title)}<small class="muted block">${m.start.slice(11, 16)}${m.clientId ? " · " + esc(clientName(m.clientId)) : ""}</small></span></a>`).join("")
      : `<p class="muted small">Nenhuma reunião agendada.</p>`;

    const mine = pend.filter((t) => t.assigneeUid === uid()).sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999")).slice(0, 6);
    $("#p-tasks").innerHTML = mine.length ? mine.map((t) => taskRow(t)).join("") : `<p class="muted small">Nenhuma tarefa pendente para você. 🎉</p>`;

    $("#p-goals").innerHTML = S.goals.length ? S.goals.slice(0, 4).map((g) => {
      const cur = goalCurrent(g), pct = g.target ? (cur / g.target) * 100 : 0, f = goalIsMoney(g) ? money : (v) => Math.round(v);
      return `<div class="goal-mini"><div class="row between"><span>${esc(g.title)}</span><strong>${Math.round(pct)}%</strong></div>${progress(pct)}<small class="muted">${f(cur)} de ${f(g.target)}</small></div>`;
    }).join("") : `<p class="muted small">Defina metas em <a href="#/gestao">Gestão</a> (ex.: 10 clientes ativos).</p>`;

    $("#p-ideas").innerHTML = exec.length ? `<div class="idea-mini-grid">${exec.slice(0, 6).map((i) => {
      const items = i.items || [], done = items.filter((x) => x.done).length;
      return `<button class="idea-mini" data-action="open-idea" data-id="${i.id}"><strong>${esc(i.title)}</strong><small class="muted">${esc(i.service)}</small>${items.length ? progress((done / items.length) * 100) : ""}</button>`;
    }).join("")}</div>` : `<p class="muted small">Nenhuma ideia em execução agora.</p>`;
  },
};
function addDaysStr(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); }
