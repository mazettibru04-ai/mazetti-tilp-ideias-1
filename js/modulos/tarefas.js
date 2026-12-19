// =============================================================
//  TAREFAS (mesma coleção "tasks" da versão 1; campo clientId é novo e opcional)
// =============================================================
import { db, doc, addDoc, updateDoc, deleteDoc, collection, serverTimestamp } from "../firebase.js";
import {
  S, actions, changes, $, esc, icon, errH, uid, memberName, clientName, todayStr, fmtDay, optionList,
  openForm, scheduleRender, toast
} from "../core.js";

const F = { who: "minhas", state: "pendentes" };

/** Linha de tarefa (usada em Tarefas, na janela da ideia e na ficha do cliente). */
export function taskRow(t, showLinks = true) {
  const overdue = !t.done && t.dueDate && t.dueDate < todayStr();
  const idea = t.ideaId ? S.ideas.find((i) => i.id === t.ideaId) : null;
  const cli = t.clientId ? clientName(t.clientId) : "";
  return `
  <div class="task ${t.done ? "done" : ""}">
    <input type="checkbox" ${t.done ? "checked" : ""} data-action="toggle-task" data-tid="${t.id}">
    <div class="task-main">
      <span class="task-title">${esc(t.title)}</span>
      <span class="task-meta small">
        <span>${icon("user", 13)} ${esc(memberName(t.assigneeUid))}</span>
        ${t.dueDate ? `<span class="${overdue ? "overdue" : ""}">${icon("calendar", 13)} ${fmtDay(t.dueDate)}${overdue ? " (atrasada)" : ""}</span>` : ""}
        ${showLinks && idea ? `<button class="link-btn" data-action="open-idea" data-id="${idea.id}">${icon("ideias", 13)} ${esc(idea.title)}</button>` : ""}
        ${showLinks && cli ? `<a class="link-btn" href="#/clientes/${t.clientId}">${icon("clientes", 13)} ${esc(cli)}</a>` : ""}
      </span>
    </div>
    <button class="icon-btn sm" data-action="delete-task" data-tid="${t.id}" title="Excluir">${icon("x", 14)}</button>
  </div>`;
}

export async function createTask({ title, ideaId = null, clientId = null, assigneeUid, dueDate }) {
  if (!title) return false;
  try {
    await addDoc(collection(db, "tasks"), {
      title, ideaId: ideaId || null, clientId: clientId || null, assigneeUid: assigneeUid || uid(), dueDate: dueDate || null,
      done: false, createdBy: uid(), createdAt: serverTimestamp(),
    });
    if (ideaId) updateDoc(doc(db, "ideas", ideaId), { updatedAt: serverTimestamp() }).catch(() => {});
    return true;
  } catch (err) { errH(err); return false; }
}

export function openNewTask(preset = {}) {
  openForm({
    title: "Nova tarefa", submit: "Criar tarefa",
    fields: [
      { name: "title", label: "O que precisa ser feito", required: true, full: true },
      { name: "assignee", label: "Responsável", type: "select", options: S.members.map((m) => [m.id, m.name]), value: uid() },
      { name: "due", label: "Prazo", type: "date" },
      { name: "idea", label: "Ideia relacionada", type: "select", options: [["", "— Nenhuma —"], ...S.ideas.map((i) => [i.id, i.title])], value: preset.ideaId || "" },
      { name: "client", label: "Cliente relacionado", type: "select", options: [["", "— Nenhum —"], ...S.clients.map((c) => [c.id, c.name])], value: preset.clientId || "" },
    ],
    onSubmit: async (v) => {
      const ok = await createTask({ title: v.title, ideaId: v.idea, clientId: v.client, assigneeUid: v.assignee, dueDate: v.due });
      if (ok) toast("Tarefa criada!");
      return ok;
    },
  });
}

export default {
  id: "tarefas", title: "Tarefas", icon: "tarefas",
  mount() {
    return `
    <div class="page-head">
      <div><h2>Tarefas</h2><p class="muted" id="tasks-count"></p></div>
      <button class="btn primary" data-action="new-task">${icon("plus", 16)} Nova tarefa</button>
    </div>
    <div class="toolbar">
      <select data-change="task-filter" data-key="who">${optionList([["minhas", "Minhas tarefas"], ["todas", "Tarefas de todos"]], F.who, (x) => x[0], (x) => x[1])}</select>
      <select data-change="task-filter" data-key="state">${optionList([["pendentes", "Pendentes"], ["concluidas", "Concluídas"], ["todas", "Todas"]], F.state, (x) => x[0], (x) => x[1])}</select>
    </div>
    <div id="task-list" class="card list-card"></div>`;
  },
  render() {
    const list = S.tasks.filter((t) =>
      (F.who === "todas" || t.assigneeUid === uid()) &&
      (F.state === "todas" || (F.state === "pendentes" ? !t.done : t.done)));
    list.sort((a, b) => (a.done - b.done) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    $("#tasks-count").textContent = `${list.length} tarefa${list.length === 1 ? "" : "s"}`;
    $("#task-list").innerHTML = list.length ? list.map((t) => taskRow(t)).join("") : `<div class="empty"><p class="muted">Nada por aqui. 🎉</p></div>`;
  },
};

Object.assign(actions, {
  "new-task": (el) => openNewTask({ clientId: el.dataset.client || "" }),
  "toggle-task": async (el) => {
    const t = S.tasks.find((x) => x.id === el.dataset.tid);
    if (!t) return;
    try { await updateDoc(doc(db, "tasks", t.id), { done: !t.done, doneAt: !t.done ? serverTimestamp() : null }); } catch (err) { errH(err); }
  },
  "delete-task": async (el) => {
    const t = S.tasks.find((x) => x.id === el.dataset.tid);
    if (!t || !confirm(`Excluir a tarefa "${t.title}"?`)) return;
    try { await deleteDoc(doc(db, "tasks", t.id)); } catch (err) { errH(err); }
  },
});
Object.assign(changes, {
  "task-filter": (el) => { F[el.dataset.key] = el.value; scheduleRender(); },
});
