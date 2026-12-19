// =============================================================
//  IDEIAS (mesma estrutura de dados da versão 1 — nada muda no banco)
// =============================================================
import {
  db, doc, addDoc, updateDoc, collection, query, orderBy, onSnapshot, serverTimestamp,
  arrayUnion, arrayRemove, increment, getDocs, writeBatch, deleteDoc
} from "../firebase.js";
import {
  S, actions, changes, inputs, forms, renderHooks, $, esc, icon, toast, errH, uid, rid, memberName,
  initials, fmtDate, fmtSize, richText, optionList, openForm, scheduleRender, uploadFile, removeStored, storageError, MAX_FILE
} from "../core.js";
import { taskRow } from "./tarefas.js";

export const SERVICES = ["Sistemas", "Posicionamento no Google (SEO)", "Páginas web", "Outros"];
export const STATUSES = [
  { id: "nova", label: "Nova" }, { id: "discussao", label: "Em discussão" }, { id: "aprovada", label: "Aprovada" },
  { id: "execucao", label: "Em execução" }, { id: "concluida", label: "Concluída" }, { id: "descartada", label: "Descartada" },
];
export const PRIORITIES = [{ id: 1, label: "Baixa" }, { id: 2, label: "Média" }, { id: 3, label: "Alta" }, { id: 4, label: "Urgente" }];
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || "—";
export const prioLabel = (n) => PRIORITIES.find((p) => p.id === Number(n))?.label || "—";

const F = { q: "", service: "", status: "ativas", priority: "", sort: "recentes" };
const M = { id: null, dirty: false, seen: false, comments: [], unsub: null }; // ideia aberta
const curIdea = () => S.ideas.find((i) => i.id === M.id);

// ---------- Lista ----------
function filtered() {
  const q = F.q.trim().toLowerCase();
  const list = S.ideas.filter((i) => {
    if (F.service && i.service !== F.service) return false;
    if (F.status === "ativas" && ["concluida", "descartada"].includes(i.status)) return false;
    if (F.status && F.status !== "ativas" && i.status !== F.status) return false;
    if (F.priority && String(i.priority) !== String(F.priority)) return false;
    if (q && ![i.title, i.description, ...(i.items || []).map((x) => x.text)].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  if (F.sort === "votos") list.sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0));
  else if (F.sort === "prioridade") list.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  return list;
}

export function ideaCard(i) {
  const voted = (i.votes || []).includes(uid());
  const items = i.items || [], done = items.filter((x) => x.done).length;
  const tasks = S.tasks.filter((t) => t.ideaId === i.id), open = tasks.filter((t) => !t.done).length;
  return `
  <article class="idea-card card hover" data-action="open-idea" data-id="${i.id}">
    <div class="badges">
      <span class="badge">${esc(i.service)}</span>
      <span class="badge st-${esc(i.status)}">${statusLabel(i.status)}</span>
      <span class="badge pr-${Number(i.priority) || 0}">${prioLabel(i.priority)}</span>
    </div>
    <h3>${esc(i.title)}</h3>
    ${i.description ? `<p class="excerpt">${esc(i.description.slice(0, 170))}${i.description.length > 170 ? "…" : ""}</p>` : ""}
    ${items.length ? `<div class="progress-bar"><span style="width:${Math.round((done / items.length) * 100)}%"></span></div>` : ""}
    <div class="card-foot">
      <button class="vote-btn ${voted ? "voted" : ""}" data-action="vote" data-id="${i.id}">▲ ${i.votes?.length || 0}</button>
      <span>${icon("msg", 14)} ${i.commentCount || 0}</span>
      ${items.length ? `<span>${icon("check", 14)} ${done}/${items.length}</span>` : ""}
      ${tasks.length ? `<span>${icon("tarefas", 14)} ${open}</span>` : ""}
      ${(i.attachments || []).length ? `<span>${icon("clip", 14)} ${i.attachments.length}</span>` : ""}
      <span class="spacer"></span>
      <span class="muted small">${esc(i.createdByName || "")} · ${fmtDate(i.updatedAt)}</span>
    </div>
  </article>`;
}

export default {
  id: "ideias", title: "Ideias", icon: "ideias",
  mount() {
    return `
    <div class="page-head">
      <div><h2>Ideias</h2><p class="muted" id="ideas-count"></p></div>
      <button class="btn primary" data-action="new-idea">${icon("plus", 16)} Nova ideia</button>
    </div>
    <div class="chips" id="service-tabs"></div>
    <div class="toolbar">
      <label class="search">${icon("search", 16)}<input type="search" data-input="idea-q" placeholder="Buscar ideias…" value="${esc(F.q)}"></label>
      <select data-change="idea-filter" data-key="status">
        <option value="ativas" ${F.status === "ativas" ? "selected" : ""}>Ativas</option>
        <option value="" ${F.status === "" ? "selected" : ""}>Todos os status</option>
        ${optionList(STATUSES, F.status, (s) => s.id, (s) => s.label)}
      </select>
      <select data-change="idea-filter" data-key="priority"><option value="">Todas as prioridades</option>${optionList(PRIORITIES, F.priority, (p) => p.id, (p) => p.label)}</select>
      <select data-change="idea-filter" data-key="sort">${optionList([["recentes", "Atualizadas recentemente"], ["votos", "Mais votadas"], ["prioridade", "Maior prioridade"]], F.sort, (x) => x[0], (x) => x[1])}</select>
    </div>
    <div id="idea-list" class="card-grid"></div>`;
  },
  render() {
    const counts = (svc) => S.ideas.filter((i) => !svc || i.service === svc).length;
    $("#service-tabs").innerHTML = ["", ...SERVICES].map((s) =>
      `<button class="chip ${F.service === s ? "active" : ""}" data-action="idea-service" data-svc="${esc(s)}">${esc(s || "Todos os serviços")} <span>${counts(s)}</span></button>`).join("");
    const list = filtered();
    $("#ideas-count").textContent = `${list.length} de ${S.ideas.length} ideia${S.ideas.length === 1 ? "" : "s"}`;
    $("#idea-list").innerHTML = !S.ideas.length
      ? `<div class="empty"><h3>Nenhuma ideia ainda</h3><p class="muted">Registre a primeira ideia da Mazetti &amp; Tilp.</p></div>`
      : list.length ? list.map(ideaCard).join("") : `<div class="empty"><p class="muted">Nenhuma ideia com esses filtros.</p></div>`;
  },
};

// ---------- Nova ideia ----------
function newIdea() {
  openForm({
    title: "Nova ideia", submit: "Criar ideia",
    fields: [
      { name: "title", label: "Título", required: true, full: true, placeholder: "Ex.: Pacote página web + Google Meu Negócio" },
      { name: "service", label: "Serviço", type: "select", options: SERVICES.map((s) => [s, s]), value: F.service || SERVICES[0] },
      { name: "priority", label: "Prioridade", type: "select", options: PRIORITIES.map((p) => [p.id, p.label]), value: 2 },
      { name: "description", label: "Descrição", type: "textarea", rows: 5, placeholder: "Explique a ideia: o que é, para quem, por que vale a pena…" },
    ],
    onSubmit: async (v) => {
      const r = await addDoc(collection(db, "ideas"), {
        title: v.title, description: v.description, service: v.service, priority: Number(v.priority), status: "nova",
        items: [], attachments: [], votes: [], commentCount: 0,
        createdBy: uid(), createdByName: S.member.name, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      setTimeout(() => openIdea(r.id), 50);
      toast("Ideia criada!");
    },
  });
}

// ---------- Detalhe da ideia (janela) ----------
export function openIdea(id) {
  closeIdea();
  Object.assign(M, { id, dirty: false, seen: false, comments: [] });
  const m = $("#idea-modal");
  m.innerHTML = `
  <div class="modal">
    <div class="modal-head">
      <input id="d-title" class="title-input" maxlength="140" data-input="idea-dirty" placeholder="Título da ideia">
      <button class="icon-btn" data-action="close-idea" title="Fechar">${icon("x")}</button>
    </div>
    <div class="modal-body">
      <div class="col-main">
        <section><h4>Descrição</h4>
          <textarea id="d-desc" rows="6" data-input="idea-dirty" placeholder="Descreva a ideia…"></textarea>
          <div id="d-save-row" class="row gap" hidden>
            <button class="btn primary sm" data-action="idea-save-text">Salvar alterações</button>
            <button class="btn sm" data-action="idea-discard-text">Descartar</button>
          </div>
        </section>
        <section><h4>O que vai ter nesta ideia</h4>
          <ul id="d-items" class="checklist"></ul>
          <form data-form="idea-item" class="inline-form">
            <input name="text" placeholder="Adicionar item (ex.: formulário de contato, painel admin…)" maxlength="200">
            <button class="btn sm">Adicionar</button>
          </form>
        </section>
        <section><h4>Anexos</h4>
          <div id="d-files" class="files"></div>
          <label class="btn sm file-btn">${icon("clip", 16)} Anexar imagens ou arquivos
            <input type="file" multiple hidden data-change="idea-upload">
          </label>
        </section>
        <section><h4>Discussão</h4>
          <div id="d-comments" class="comments"></div>
          <form data-form="idea-comment" class="comment-form">
            <textarea name="text" id="d-comment-input" rows="2" placeholder="Escreva um comentário… (Ctrl+Enter envia)"></textarea>
            <button class="btn primary sm">Comentar</button>
          </form>
        </section>
      </div>
      <aside class="col-side">
        <label class="field"><span>Status</span><select id="d-status" data-change="idea-field" data-field="status">${optionList(STATUSES, "", (s) => s.id, (s) => s.label)}</select></label>
        <label class="field"><span>Serviço</span><select id="d-service" data-change="idea-field" data-field="service">${optionList(SERVICES, "")}</select></label>
        <label class="field"><span>Prioridade</span><select id="d-priority" data-change="idea-field" data-field="priority">${optionList(PRIORITIES, "", (p) => p.id, (p) => p.label)}</select></label>
        <div id="d-vote"></div>
        <div class="side-block"><h4>Tarefas</h4>
          <div id="d-tasks"></div>
          <form data-form="idea-task" class="task-form">
            <input name="title" placeholder="Nova tarefa…" required maxlength="160">
            <div class="row gap"><select name="assignee" id="d-task-assignee"></select><input name="due" type="date"></div>
            <button class="btn sm full">${icon("plus", 14)} Adicionar tarefa</button>
          </form>
        </div>
        <div id="d-meta" class="meta muted small"></div>
        <button class="btn danger sm full" data-action="delete-idea">${icon("trash", 14)} Excluir ideia</button>
      </aside>
    </div>
  </div>`;
  m.hidden = false;
  document.body.classList.add("no-scroll");
  updateModal();
  M.unsub = onSnapshot(query(collection(db, "ideas", id, "comments"), orderBy("createdAt", "asc")), (s) => {
    M.comments = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    renderComments();
  }, errH);
}
function closeIdea() {
  M.unsub?.(); M.unsub = null; M.id = null;
  const m = $("#idea-modal");
  if (m) { m.hidden = true; m.innerHTML = ""; }
  if ($("#dialog")?.hidden !== false) document.body.classList.remove("no-scroll");
}
export function closeIdeaIfAllowed() {
  if (!M.dirty || confirm("Descartar as alterações não salvas?")) closeIdea();
}
function fillEditors(force) {
  const idea = curIdea();
  if (!idea) return;
  if (force) M.dirty = false;
  if (!M.dirty) { $("#d-title").value = idea.title || ""; $("#d-desc").value = idea.description || ""; }
  $("#d-save-row").hidden = !M.dirty;
}
function updateModal() {
  if (!M.id) return;
  const idea = curIdea();
  if (!idea) { if (M.seen) { closeIdea(); toast("Esta ideia foi excluída."); } return; }
  M.seen = true;
  fillEditors(false);
  const setSel = (sel, v) => { const el = $(sel); if (el && document.activeElement !== el) el.value = String(v ?? ""); };
  setSel("#d-status", idea.status); setSel("#d-service", idea.service); setSel("#d-priority", idea.priority);

  const items = idea.items || [];
  $("#d-items").innerHTML = items.length ? items.map((it) => `
    <li class="${it.done ? "done" : ""}">
      <input type="checkbox" ${it.done ? "checked" : ""} data-action="idea-toggle-item" data-item="${it.id}">
      <span>${esc(it.text)}</span>
      <button class="icon-btn sm" data-action="idea-remove-item" data-item="${it.id}" title="Remover">${icon("x", 14)}</button>
    </li>`).join("") : `<li class="muted small empty-line">Nenhum item ainda. Liste aqui as funções, entregas ou partes desta ideia.</li>`;

  const files = idea.attachments || [];
  $("#d-files").innerHTML = files.length ? files.map((f, idx) => fileTile(f, `data-action="idea-remove-file" data-idx="${idx}"`)).join("") : `<p class="muted small">Nenhum anexo.</p>`;

  const votes = idea.votes || [], voted = votes.includes(uid());
  $("#d-vote").innerHTML = `
    <button class="vote-big ${voted ? "voted" : ""}" data-action="vote" data-id="${idea.id}">▲ ${voted ? "Votei" : "Votar"} · ${votes.length}</button>
    ${votes.length ? `<p class="muted small">Votos: ${votes.map((v) => esc(memberName(v))).join(", ")}</p>` : ""}`;

  const tasks = S.tasks.filter((t) => t.ideaId === idea.id);
  $("#d-tasks").innerHTML = tasks.length ? tasks.map((t) => taskRow(t, false)).join("") : `<p class="muted small">Nenhuma tarefa.</p>`;
  const asg = $("#d-task-assignee");
  if (document.activeElement !== asg) asg.innerHTML = optionList(S.members, asg.value || uid(), (m) => m.id, (m) => m.name);
  $("#d-meta").innerHTML = `Criada por ${esc(idea.createdByName || "—")} em ${fmtDate(idea.createdAt, true)}<br>Atualizada em ${fmtDate(idea.updatedAt, true)}`;
}
renderHooks.push(updateModal);

/** Bloco visual de um anexo (usado em várias áreas). */
export function fileTile(f, removeAttrs = "") {
  const isImg = (f.type || "").startsWith("image/");
  return `<div class="file">
    ${isImg ? `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy"></a>` : `<div class="file-ico">${icon("file", 20)}</div>`}
    <div class="file-info"><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a><span class="muted small">${[fmtSize(f.size), f.by, f.docType].filter(Boolean).map(esc).join(" · ")}</span></div>
    <a class="icon-btn sm" href="${esc(f.url)}" target="_blank" rel="noopener" title="Abrir/baixar">${icon("download", 14)}</a>
    ${removeAttrs ? `<button class="icon-btn sm" ${removeAttrs} title="Remover">${icon("x", 14)}</button>` : ""}
  </div>`;
}

function renderComments() {
  const box = $("#d-comments");
  if (!box) return;
  box.innerHTML = M.comments.length ? M.comments.map((c) => `
    <div class="comment">
      <span class="avatar sm">${esc(initials(c.authorName))}</span>
      <div class="comment-body">
        <div class="comment-head"><strong>${esc(c.authorName)}</strong><span class="muted small">${fmtDate(c.createdAt, true)}</span>
        ${c.authorUid === uid() ? `<button class="link-btn small" data-action="idea-delete-comment" data-cid="${c.id}">apagar</button>` : ""}</div>
        <div>${richText(c.text)}</div>
      </div>
    </div>`).join("") : `<p class="muted small">Ninguém comentou ainda. Comece a discussão!</p>`;
  box.scrollTop = box.scrollHeight;
}

const ideaRef = () => doc(db, "ideas", M.id);
const touch = (extra) => updateDoc(ideaRef(), { ...extra, updatedAt: serverTimestamp() }).catch(errH);
const saveItems = (items) => touch({ items });

async function addComment() {
  const inp = $("#d-comment-input");
  const text = inp.value.trim();
  if (!text || !M.id) return;
  inp.value = "";
  try {
    await addDoc(collection(db, "ideas", M.id, "comments"), { text, authorUid: uid(), authorName: S.member.name, createdAt: serverTimestamp() });
    await updateDoc(ideaRef(), { commentCount: increment(1), updatedAt: serverTimestamp() });
  } catch (err) { errH(err); inp.value = text; }
}

Object.assign(actions, {
  "new-idea": newIdea,
  "open-idea": (el) => openIdea(el.dataset.id),
  "close-idea": closeIdeaIfAllowed,
  "idea-service": (el) => { F.service = el.dataset.svc; scheduleRender(); },
  vote: async (el) => {
    const idea = S.ideas.find((i) => i.id === el.dataset.id);
    if (!idea) return;
    const voted = (idea.votes || []).includes(uid());
    try { await updateDoc(doc(db, "ideas", idea.id), { votes: voted ? arrayRemove(uid()) : arrayUnion(uid()) }); } catch (err) { errH(err); }
  },
  "idea-save-text": async () => {
    const title = $("#d-title").value.trim();
    if (!title) { toast("O título não pode ficar vazio."); return; }
    try {
      await updateDoc(ideaRef(), { title, description: $("#d-desc").value.trim(), updatedAt: serverTimestamp() });
      M.dirty = false; $("#d-save-row").hidden = true; toast("Salvo!");
    } catch (err) { errH(err); }
  },
  "idea-discard-text": () => fillEditors(true),
  "idea-toggle-item": (el) => saveItems((curIdea().items || []).map((x) => (x.id === el.dataset.item ? { ...x, done: !x.done } : x))),
  "idea-remove-item": (el) => saveItems((curIdea().items || []).filter((x) => x.id !== el.dataset.item)),
  "idea-remove-file": async (el) => {
    const att = (curIdea().attachments || [])[Number(el.dataset.idx)];
    if (!att || !confirm(`Remover o anexo "${att.name}"?`)) return;
    await removeStored(att.path);
    touch({ attachments: arrayRemove(att) });
  },
  "idea-delete-comment": async (el) => {
    if (!confirm("Apagar este comentário?")) return;
    try {
      await deleteDoc(doc(db, "ideas", M.id, "comments", el.dataset.cid));
      await updateDoc(ideaRef(), { commentCount: increment(-1) });
    } catch (err) { errH(err); }
  },
  "delete-idea": async () => {
    const idea = curIdea();
    if (!idea || !confirm(`Excluir a ideia "${idea.title}"?\n\nIsso apaga também os comentários, tarefas e anexos dela, e não pode ser desfeito.`)) return;
    try {
      const batch = writeBatch(db);
      (await getDocs(collection(db, "ideas", idea.id, "comments"))).forEach((d) => batch.delete(d.ref));
      S.tasks.filter((t) => t.ideaId === idea.id).forEach((t) => batch.delete(doc(db, "tasks", t.id)));
      batch.delete(doc(db, "ideas", idea.id));
      await batch.commit();
      for (const a of idea.attachments || []) await removeStored(a.path);
      closeIdea();
      toast("Ideia excluída.");
    } catch (err) { errH(err); }
  },
});
Object.assign(inputs, {
  "idea-q": (el) => { F.q = el.value; scheduleRender(); },
  "idea-dirty": () => { M.dirty = true; $("#d-save-row").hidden = false; },
});
Object.assign(changes, {
  "idea-filter": (el) => { F[el.dataset.key] = el.value; scheduleRender(); },
  "idea-field": (el) => touch({ [el.dataset.field]: el.dataset.field === "priority" ? Number(el.value) : el.value }),
  "idea-upload": async (el) => {
    const files = [...el.files]; el.value = "";
    const id = M.id;
    for (const file of files) {
      if (file.size > MAX_FILE) { toast(`"${file.name}" passa de 10 MB.`); continue; }
      try {
        const meta = await uploadFile(file, `ideas/${id}`, (p) => toast(`Enviando ${file.name}… ${p}%`));
        await updateDoc(doc(db, "ideas", id), { attachments: arrayUnion({ ...meta, by: S.member.name, at: Date.now() }), updatedAt: serverTimestamp() });
        toast("Anexo enviado!");
      } catch (err) { toast(storageError(err)); }
    }
  },
});
Object.assign(forms, {
  "idea-item": (f) => {
    const text = f.text.value.trim();
    if (!text) return;
    f.text.value = "";
    saveItems([...(curIdea().items || []), { id: rid(), text, done: false }]);
  },
  "idea-comment": addComment,
  "idea-task": async (f) => {
    const { createTask } = await import("./tarefas.js");
    const ok = await createTask({ title: f.title.value.trim(), ideaId: M.id, assigneeUid: f.assignee.value, dueDate: f.due.value });
    if (ok) { f.title.value = ""; f.due.value = ""; }
  },
});
document.addEventListener("keydown", (e) => {
  if (e.target.id === "d-comment-input" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addComment(); }
  if (e.target.id === "d-title" && e.key === "Enter") { e.preventDefault(); actions["idea-save-text"](); }
});
