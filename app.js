// =============================================================
//  Mazetti & Tilp — Central de Ideias
//  Firebase (Auth + Firestore + Storage) · JavaScript puro
// =============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, orderBy,
  onSnapshot, serverTimestamp, arrayUnion, arrayRemove, increment, getDocs, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { firebaseConfig, OWNER_EMAILS } from "./firebase-config.js";

// ---------- Constantes ----------
const SERVICES = ["Sistemas", "Posicionamento no Google (SEO)", "Páginas web", "Outros"];
const STATUSES = [
  { id: "nova", label: "Nova" },
  { id: "discussao", label: "Em discussão" },
  { id: "aprovada", label: "Aprovada" },
  { id: "execucao", label: "Em execução" },
  { id: "concluida", label: "Concluída" },
  { id: "descartada", label: "Descartada" },
];
const PRIORITIES = [
  { id: 1, label: "Baixa" },
  { id: 2, label: "Média" },
  { id: 3, label: "Alta" },
  { id: 4, label: "Urgente" },
];
const MAX_FILE = 10 * 1024 * 1024;

// ---------- Estado ----------
const S = {
  user: null, member: null,
  members: [], ideas: [], tasks: [], invites: [], comments: [],
  view: "ideias",
  filters: { q: "", service: "", status: "ativas", priority: "", sort: "recentes" },
  taskFilters: { who: "minhas", state: "pendentes" },
  openIdeaId: null, textDirty: false, pendingName: null,
  unsubs: [], ideaUnsubs: [],
};

// ---------- Utilidades ----------
const $ = (s, root = document) => root.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || "—";
const prioLabel = (n) => PRIORITIES.find((p) => p.id === Number(n))?.label || "—";
const memberName = (uid) => S.members.find((m) => m.id === uid)?.name || "—";
const initials = (name) => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const todayStr = () => new Date().toLocaleDateString("sv-SE"); // yyyy-mm-dd
const curIdea = () => S.ideas.find((i) => i.id === S.openIdeaId);
const appUrl = () => location.origin + location.pathname;
const uid = () => S.user?.uid;
const rid = () => Math.random().toString(36).slice(2, 10);

function toDate(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === "function") return ts.toDate();
  return new Date(ts);
}
function fmtDate(ts, withTime = false) {
  const d = toDate(ts);
  if (!d || isNaN(d)) return "";
  return withTime
    ? d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR");
}
function fmtDue(s) {
  if (!s) return "";
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}
function fmtSize(b) {
  if (!b) return "";
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return Math.round(b / 1024) + " KB";
  return (b / 1024 / 1024).toFixed(1) + " MB";
}
function richText(t) {
  return esc(t)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, "<br>");
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}
function errH(err) {
  console.error(err);
  toast(err?.code === "permission-denied" ? "Sem permissão para fazer isso." : "Erro: " + (err?.message || err));
}
function show(which) {
  for (const id of ["setup", "loading", "auth", "blocked", "app"]) {
    const el = $("#screen-" + id);
    if (el) el.hidden = id !== which;
  }
}
const optionList = (items, selected, getId = (x) => x, getLabel = (x) => x) =>
  items.map((x) => `<option value="${esc(getId(x))}" ${String(getId(x)) === String(selected) ? "selected" : ""}>${esc(getLabel(x))}</option>`).join("");

// ---------- Firebase ----------
const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("COLE");
let auth, db, storage;

if (!configured) {
  show("setup");
} else {
  const fbApp = initializeApp(firebaseConfig);
  auth = getAuth(fbApp);
  db = getFirestore(fbApp);
  storage = getStorage(fbApp);

  onAuthStateChanged(auth, async (user) => {
    stopListeners();
    S.user = user;
    S.member = null;
    if (!user) { show("auth"); return; }
    show("loading");
    try { await bootstrap(user); }
    catch (err) { console.error(err); showBlocked(user.email); }
  });
}

// ---------- Autenticação ----------
let authMode = "login";
function setAuthMode(m) {
  authMode = m;
  $("#auth-name-row").hidden = m !== "signup";
  $("#auth-pass-row").hidden = m === "reset";
  $("#auth-pass").required = m !== "reset";
  $("#auth-pass").autocomplete = m === "signup" ? "new-password" : "current-password";
  $("#auth-submit").textContent = { login: "Entrar", signup: "Criar conta", reset: "Enviar link de redefinição" }[m];
  document.querySelectorAll(".tabs [data-auth-mode]").forEach((b) => b.classList.toggle("active", b.dataset.authMode === m));
  $("#auth-error").textContent = "";
  $("#auth-error").classList.remove("ok");
}
document.querySelectorAll("[data-auth-mode]").forEach((b) => b.addEventListener("click", () => setAuthMode(b.dataset.authMode)));

function authMsg(err) {
  const c = err?.code || "";
  if (c === "custom/name") return "Digite seu nome.";
  if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-login-credentials"].includes(c)) return "E-mail ou senha incorretos.";
  if (c === "auth/email-already-in-use") return "Este e-mail já tem conta. Use a aba Entrar.";
  if (c === "auth/weak-password") return "A senha precisa ter pelo menos 6 caracteres.";
  if (c === "auth/invalid-email") return "E-mail inválido.";
  if (c === "auth/too-many-requests") return "Muitas tentativas. Espere um pouco e tente de novo.";
  if (c === "auth/unauthorized-domain") return "Este domínio não está autorizado no Firebase (veja o LEIAME).";
  return err?.message || "Algo deu errado.";
}

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!configured) return;
  const email = $("#auth-email").value.trim().toLowerCase();
  const pass = $("#auth-pass").value;
  const name = $("#auth-name").value.trim();
  const btn = $("#auth-submit");
  const msg = $("#auth-error");
  msg.textContent = ""; msg.classList.remove("ok");
  btn.disabled = true;
  try {
    if (authMode === "login") {
      await signInWithEmailAndPassword(auth, email, pass);
    } else if (authMode === "signup") {
      if (!name) throw { code: "custom/name" };
      S.pendingName = name;
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
    } else {
      await sendPasswordResetEmail(auth, email);
      msg.textContent = "Pronto! Enviamos um link para o seu e-mail.";
      msg.classList.add("ok");
    }
  } catch (err) {
    msg.textContent = authMsg(err);
  }
  btn.disabled = false;
});

async function bootstrap(user) {
  const email = (user.email || "").toLowerCase();
  const mRef = doc(db, "members", user.uid);
  let snap = await getDoc(mRef);
  if (!snap.exists()) {
    let role = null;
    if (OWNER_EMAILS.map((e) => e.toLowerCase()).includes(email)) role = "admin";
    else {
      try { if ((await getDoc(doc(db, "invites", email))).exists()) role = "member"; } catch (e) { /* sem convite */ }
    }
    if (!role) { showBlocked(email); return; }
    await setDoc(mRef, {
      name: user.displayName || S.pendingName || email.split("@")[0],
      email, role, createdAt: serverTimestamp(),
    });
    snap = await getDoc(mRef);
  }
  S.member = { id: user.uid, ...snap.data() };
  startListeners();
  show("app");
  renderHeader();
  switchView(S.view);
}

function showBlocked(email) {
  $("#blocked-email").textContent = email || "";
  show("blocked");
}

// ---------- Listeners em tempo real ----------
const data = (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });

function startListeners() {
  S.unsubs.push(onSnapshot(query(collection(db, "ideas"), orderBy("updatedAt", "desc")), (s) => {
    S.ideas = s.docs.map(data); render();
  }, errH));
  S.unsubs.push(onSnapshot(query(collection(db, "members"), orderBy("name")), (s) => {
    S.members = s.docs.map(data);
    const me = S.members.find((m) => m.id === uid());
    if (me) { S.member = me; renderHeader(); }
    else if (S.member) { signOut(auth); toast("Seu acesso foi removido."); return; }
    render();
  }, errH));
  S.unsubs.push(onSnapshot(query(collection(db, "tasks"), orderBy("createdAt", "desc")), (s) => {
    S.tasks = s.docs.map(data); render(); renderHeader();
  }, errH));
  S.unsubs.push(onSnapshot(collection(db, "invites"), (s) => {
    S.invites = s.docs.map(data); render();
  }, errH));
}
function stopListeners() {
  S.unsubs.forEach((u) => u()); S.unsubs = [];
  closeIdea(); closeDialog();
  S.ideas = []; S.members = []; S.tasks = []; S.invites = [];
}

// ---------- Cabeçalho e navegação ----------
function renderHeader() {
  if (!S.member) return;
  $("#me-name").textContent = S.member.name;
  $("#me-avatar").textContent = initials(S.member.name);
  const pending = S.tasks.filter((t) => !t.done && t.assigneeUid === uid()).length;
  const pill = $("#nav-task-count");
  pill.hidden = !pending;
  pill.textContent = pending;
  document.querySelectorAll(".nav [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === S.view));
}

function switchView(v) {
  S.view = v;
  const root = $("#view");
  if (v === "ideias") root.innerHTML = ideasShell();
  else if (v === "tarefas") root.innerHTML = tasksShell();
  else root.innerHTML = teamShell();
  renderHeader();
  render();
}

function render() {
  if (!S.member) return;
  if (S.view === "ideias") renderIdeas();
  else if (S.view === "tarefas") renderTasks();
  else renderTeam();
  updateIdeaModal();
}

// ---------- Vista: Ideias ----------
function ideasShell() {
  const f = S.filters;
  return `
  <div class="page-head">
    <div><h1>Ideias</h1><p class="muted" id="ideas-count"></p></div>
    <button class="btn primary" data-action="new-idea">+ Nova ideia</button>
  </div>
  <div class="service-tabs" id="service-tabs"></div>
  <div class="toolbar">
    <input id="f-q" type="search" placeholder="🔎 Buscar ideias…" value="${esc(f.q)}">
    <select id="f-status" data-change="filter" data-key="status">
      <option value="ativas" ${f.status === "ativas" ? "selected" : ""}>Ativas (sem concluídas/descartadas)</option>
      <option value="" ${f.status === "" ? "selected" : ""}>Todos os status</option>
      ${optionList(STATUSES, f.status, (s) => s.id, (s) => s.label)}
    </select>
    <select id="f-priority" data-change="filter" data-key="priority">
      <option value="">Todas as prioridades</option>
      ${optionList(PRIORITIES, f.priority, (p) => p.id, (p) => p.label)}
    </select>
    <select id="f-sort" data-change="filter" data-key="sort">
      ${optionList([["recentes", "Atualizadas recentemente"], ["votos", "Mais votadas"], ["prioridade", "Maior prioridade"], ["novas", "Criadas recentemente"]], f.sort, (x) => x[0], (x) => x[1])}
    </select>
  </div>
  <div id="idea-list" class="idea-grid"></div>`;
}

function filteredIdeas() {
  const f = S.filters;
  const q = f.q.trim().toLowerCase();
  const list = S.ideas.filter((i) => {
    if (f.service && i.service !== f.service) return false;
    if (f.status === "ativas" && ["concluida", "descartada"].includes(i.status)) return false;
    if (f.status && f.status !== "ativas" && i.status !== f.status) return false;
    if (f.priority && String(i.priority) !== String(f.priority)) return false;
    if (q) {
      const hay = [i.title, i.description, ...(i.items || []).map((x) => x.text)].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (f.sort === "votos") list.sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0));
  else if (f.sort === "prioridade") list.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  else if (f.sort === "novas") list.sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
  return list;
}

function renderIdeas() {
  const listEl = $("#idea-list");
  if (!listEl) return;
  // abas por serviço
  const counts = (svc) => S.ideas.filter((i) => !svc || i.service === svc).length;
  $("#service-tabs").innerHTML = ["", ...SERVICES].map((s) =>
    `<button class="${S.filters.service === s ? "active" : ""}" data-action="filter-service" data-svc="${esc(s)}">${esc(s || "Todos os serviços")} <span>${counts(s)}</span></button>`
  ).join("");

  const list = filteredIdeas();
  $("#ideas-count").textContent = `${list.length} de ${S.ideas.length} ideia${S.ideas.length === 1 ? "" : "s"}`;
  if (!S.ideas.length) {
    listEl.innerHTML = `<div class="empty"><div class="empty-ico">💡</div><h3>Nenhuma ideia ainda</h3><p class="muted">Comece registrando a primeira ideia da Mazetti &amp; Tilp.</p><button class="btn primary" data-action="new-idea">+ Nova ideia</button></div>`;
    return;
  }
  if (!list.length) { listEl.innerHTML = `<div class="empty"><p class="muted">Nenhuma ideia com esses filtros.</p></div>`; return; }
  listEl.innerHTML = list.map(ideaCard).join("");
}

function ideaCard(i) {
  const voted = (i.votes || []).includes(uid());
  const items = i.items || [];
  const done = items.filter((x) => x.done).length;
  const tasks = S.tasks.filter((t) => t.ideaId === i.id);
  const tasksOpen = tasks.filter((t) => !t.done).length;
  return `
  <article class="idea-card" data-action="open-idea" data-id="${i.id}">
    <div class="badges">
      <span class="badge svc">${esc(i.service)}</span>
      <span class="badge st-${esc(i.status)}">${statusLabel(i.status)}</span>
      <span class="badge pr-${Number(i.priority) || 0}">${prioLabel(i.priority)}</span>
    </div>
    <h3>${esc(i.title)}</h3>
    ${i.description ? `<p class="excerpt">${esc(i.description.slice(0, 180))}${i.description.length > 180 ? "…" : ""}</p>` : ""}
    ${items.length ? `<div class="progress-bar" title="${done}/${items.length} itens"><span style="width:${Math.round((done / items.length) * 100)}%"></span></div>` : ""}
    <div class="card-foot">
      <button class="vote-btn ${voted ? "voted" : ""}" data-action="vote" data-id="${i.id}" title="Votar">▲ ${i.votes?.length || 0}</button>
      <span title="Comentários">💬 ${i.commentCount || 0}</span>
      ${items.length ? `<span title="Itens">☑ ${done}/${items.length}</span>` : ""}
      ${tasks.length ? `<span title="Tarefas abertas">✅ ${tasksOpen}</span>` : ""}
      ${(i.attachments || []).length ? `<span title="Anexos">📎 ${i.attachments.length}</span>` : ""}
      <span class="spacer"></span>
      <span class="muted small">${esc(i.createdByName || "")} · ${fmtDate(i.updatedAt)}</span>
    </div>
  </article>`;
}

async function toggleVote(id) {
  const idea = S.ideas.find((i) => i.id === id);
  if (!idea) return;
  const voted = (idea.votes || []).includes(uid());
  try { await updateDoc(doc(db, "ideas", id), { votes: voted ? arrayRemove(uid()) : arrayUnion(uid()) }); }
  catch (err) { errH(err); }
}

// ---------- Nova ideia ----------
function openNewIdea() {
  openDialog(`
    <form id="new-idea-form" class="dialog-card">
      <div class="dialog-head"><h2>Nova ideia</h2><button type="button" class="icon-btn" data-action="close-dialog">✕</button></div>
      <label>Título<input name="title" required maxlength="140" placeholder="Ex.: Pacote de página web + Google Meu Negócio"></label>
      <div class="grid-2">
        <label>Serviço<select name="service">${optionList(SERVICES, S.filters.service || SERVICES[0])}</select></label>
        <label>Prioridade<select name="priority">${optionList(PRIORITIES, 2, (p) => p.id, (p) => p.label)}</select></label>
      </div>
      <label>Descrição<textarea name="description" rows="5" placeholder="Explique a ideia: o que é, para quem, por que vale a pena…"></textarea></label>
      <div class="dialog-actions"><button type="button" class="btn" data-action="close-dialog">Cancelar</button><button class="btn primary">Criar ideia</button></div>
    </form>`);
  $("#new-idea-form [name=title]").focus();
}

async function createIdea(form) {
  const fd = new FormData(form);
  const title = String(fd.get("title")).trim();
  if (!title) return;
  form.querySelector("button.primary").disabled = true;
  try {
    const r = await addDoc(collection(db, "ideas"), {
      title,
      description: String(fd.get("description") || "").trim(),
      service: fd.get("service"),
      priority: Number(fd.get("priority")),
      status: "nova",
      items: [], attachments: [], votes: [], commentCount: 0,
      createdBy: uid(), createdByName: S.member.name,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    closeDialog();
    openIdea(r.id);
    toast("Ideia criada!");
  } catch (err) { errH(err); form.querySelector("button.primary").disabled = false; }
}

// ---------- Detalhe da ideia ----------
function openIdea(id) {
  closeIdea();
  S.openIdeaId = id;
  S.comments = [];
  S.textDirty = false;
  S.ideaSeen = false;
  const m = $("#idea-modal");
  m.innerHTML = `
  <div class="modal">
    <div class="modal-head">
      <input id="d-title" class="title-input" maxlength="140" placeholder="Título da ideia">
      <button class="icon-btn" data-action="close-idea" title="Fechar">✕</button>
    </div>
    <div class="modal-body">
      <div class="col-main">
        <section>
          <h4>Descrição</h4>
          <textarea id="d-desc" rows="6" placeholder="Descreva a ideia…"></textarea>
          <div id="d-save-row" class="row gap" hidden>
            <button class="btn primary sm" data-action="save-text">Salvar alterações</button>
            <button class="btn sm" data-action="discard-text">Descartar</button>
          </div>
        </section>
        <section>
          <h4>O que vai ter nesta ideia</h4>
          <ul id="d-items" class="checklist"></ul>
          <form id="d-item-form" class="inline-form">
            <input id="d-item-input" placeholder="Adicionar item (ex.: formulário de contato, painel admin…)" maxlength="200">
            <button class="btn sm">Adicionar</button>
          </form>
        </section>
        <section>
          <h4>Anexos</h4>
          <div id="d-files" class="files"></div>
          <div id="d-upload-progress"></div>
          <label class="btn sm file-btn">📎 Anexar imagens ou arquivos
            <input type="file" id="d-file-input" multiple hidden data-change="upload">
          </label>
          <span class="muted small">Até 10 MB por arquivo</span>
        </section>
        <section>
          <h4>Discussão</h4>
          <div id="d-comments" class="comments"></div>
          <form id="d-comment-form" class="comment-form">
            <textarea id="d-comment-input" rows="2" placeholder="Escreva um comentário… (Ctrl+Enter envia)"></textarea>
            <button class="btn primary sm">Comentar</button>
          </form>
        </section>
      </div>
      <aside class="col-side">
        <label>Status<select id="d-status" data-change="idea-field" data-field="status">${optionList(STATUSES, "", (s) => s.id, (s) => s.label)}</select></label>
        <label>Serviço<select id="d-service" data-change="idea-field" data-field="service">${optionList(SERVICES, "")}</select></label>
        <label>Prioridade<select id="d-priority" data-change="idea-field" data-field="priority">${optionList(PRIORITIES, "", (p) => p.id, (p) => p.label)}</select></label>
        <div id="d-vote"></div>
        <div class="side-block">
          <h4>Tarefas</h4>
          <div id="d-tasks"></div>
          <form id="d-task-form" class="task-form">
            <input name="title" placeholder="Nova tarefa…" required maxlength="160">
            <div class="grid-2">
              <select name="assignee" id="d-task-assignee"></select>
              <input name="due" type="date">
            </div>
            <button class="btn sm full">+ Adicionar tarefa</button>
          </form>
        </div>
        <div id="d-meta" class="meta muted small"></div>
        <button class="btn danger sm full" data-action="delete-idea">Excluir ideia</button>
      </aside>
    </div>
  </div>`;
  m.hidden = false;
  document.body.classList.add("no-scroll");
  fillEditors(true);
  updateIdeaModal();
  S.ideaUnsubs.push(onSnapshot(query(collection(db, "ideas", id, "comments"), orderBy("createdAt", "asc")), (s) => {
    S.comments = s.docs.map(data);
    renderComments();
  }, errH));
}

function closeIdea() {
  S.ideaUnsubs.forEach((u) => u()); S.ideaUnsubs = [];
  S.openIdeaId = null;
  const m = $("#idea-modal");
  if (m) { m.hidden = true; m.innerHTML = ""; }
  if ($("#dialog")?.hidden !== false) document.body.classList.remove("no-scroll");
}

function fillEditors(force) {
  const idea = curIdea();
  if (!idea) return;
  if (force) S.textDirty = false;
  if (!S.textDirty) {
    $("#d-title").value = idea.title || "";
    $("#d-desc").value = idea.description || "";
  }
  $("#d-save-row").hidden = !S.textDirty;
}

function updateIdeaModal() {
  if (!S.openIdeaId) return;
  const idea = curIdea();
  if (!idea) {
    if (S.ideaSeen) { closeIdea(); toast("Esta ideia foi excluída."); }
    return;
  }
  S.ideaSeen = true;
  fillEditors(false);
  const setSel = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = String(v ?? ""); };
  setSel("#d-status", idea.status);
  setSel("#d-service", idea.service);
  setSel("#d-priority", idea.priority);

  // itens
  const items = idea.items || [];
  $("#d-items").innerHTML = items.length
    ? items.map((it) => `
      <li class="${it.done ? "done" : ""}">
        <input type="checkbox" ${it.done ? "checked" : ""} data-action="toggle-item" data-item="${it.id}">
        <span>${esc(it.text)}</span>
        <button class="icon-btn sm" data-action="remove-item" data-item="${it.id}" title="Remover">✕</button>
      </li>`).join("")
    : `<li class="muted small empty-line">Nenhum item ainda. Liste aqui as funções, entregas ou partes desta ideia.</li>`;

  // anexos
  const files = idea.attachments || [];
  $("#d-files").innerHTML = files.length
    ? files.map((f, idx) => {
        const isImg = (f.type || "").startsWith("image/");
        return `<div class="file">
          ${isImg ? `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.name)}"></a>` : `<div class="file-ico">📄</div>`}
          <div class="file-info"><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a><span class="muted small">${fmtSize(f.size)} · ${esc(f.by || "")}</span></div>
          <button class="icon-btn sm" data-action="remove-file" data-idx="${idx}" title="Remover">✕</button>
        </div>`;
      }).join("")
    : `<p class="muted small">Nenhum anexo.</p>`;

  // votos
  const votes = idea.votes || [];
  const voted = votes.includes(uid());
  $("#d-vote").innerHTML = `
    <button class="vote-big ${voted ? "voted" : ""}" data-action="vote" data-id="${idea.id}">▲ ${voted ? "Votei" : "Votar"} · ${votes.length}</button>
    ${votes.length ? `<p class="muted small">Votos: ${votes.map((v) => esc(memberName(v))).join(", ")}</p>` : ""}`;

  // tarefas
  const tasks = S.tasks.filter((t) => t.ideaId === idea.id);
  $("#d-tasks").innerHTML = tasks.length ? tasks.map((t) => taskRow(t, false)).join("") : `<p class="muted small">Nenhuma tarefa.</p>`;
  const asg = $("#d-task-assignee");
  if (document.activeElement !== asg) {
    const cur = asg.value || uid();
    asg.innerHTML = optionList(S.members, cur, (m) => m.id, (m) => m.name);
  }

  $("#d-meta").innerHTML = `Criada por ${esc(idea.createdByName || "—")} em ${fmtDate(idea.createdAt, true)}<br>Atualizada em ${fmtDate(idea.updatedAt, true)}`;
}

function renderComments() {
  const box = $("#d-comments");
  if (!box) return;
  box.innerHTML = S.comments.length
    ? S.comments.map((c) => `
      <div class="comment">
        <span class="avatar sm">${esc(initials(c.authorName))}</span>
        <div class="comment-body">
          <div class="comment-head"><strong>${esc(c.authorName)}</strong><span class="muted small">${fmtDate(c.createdAt, true)}</span>
          ${c.authorUid === uid() ? `<button class="link-btn small" data-action="delete-comment" data-cid="${c.id}">apagar</button>` : ""}</div>
          <div>${richText(c.text)}</div>
        </div>
      </div>`).join("")
    : `<p class="muted small">Ninguém comentou ainda. Comece a discussão!</p>`;
  box.scrollTop = box.scrollHeight;
}

async function saveText() {
  const idea = curIdea();
  const title = $("#d-title").value.trim();
  if (!title) { toast("O título não pode ficar vazio."); return; }
  try {
    await updateDoc(doc(db, "ideas", idea.id), { title, description: $("#d-desc").value.trim(), updatedAt: serverTimestamp() });
    S.textDirty = false;
    $("#d-save-row").hidden = true;
    toast("Salvo!");
  } catch (err) { errH(err); }
}

async function setIdeaField(field, value) {
  const idea = curIdea();
  if (!idea) return;
  const v = field === "priority" ? Number(value) : value;
  try { await updateDoc(doc(db, "ideas", idea.id), { [field]: v, updatedAt: serverTimestamp() }); }
  catch (err) { errH(err); }
}

async function saveItems(items) {
  const idea = curIdea();
  try { await updateDoc(doc(db, "ideas", idea.id), { items, updatedAt: serverTimestamp() }); }
  catch (err) { errH(err); }
}
function addItem() {
  const inp = $("#d-item-input");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  saveItems([...(curIdea().items || []), { id: rid(), text, done: false }]);
}
function toggleItem(itemId) {
  saveItems((curIdea().items || []).map((x) => (x.id === itemId ? { ...x, done: !x.done } : x)));
}
function removeItem(itemId) {
  saveItems((curIdea().items || []).filter((x) => x.id !== itemId));
}

async function uploadFiles(fileList) {
  const idea = curIdea();
  if (!idea) return;
  const box = $("#d-upload-progress");
  for (const file of fileList) {
    if (file.size > MAX_FILE) { toast(`"${file.name}" passa de 10 MB.`); continue; }
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    const path = `ideas/${idea.id}/${Date.now()}_${safe}`;
    const r = ref(storage, path);
    const row = document.createElement("div");
    row.className = "upload-row small";
    row.textContent = `Enviando ${file.name}… 0%`;
    box.append(row);
    try {
      await new Promise((resolve, reject) => {
        const task = uploadBytesResumable(r, file, { contentType: file.type || "application/octet-stream" });
        task.on("state_changed",
          (s) => (row.textContent = `Enviando ${file.name}… ${Math.round((s.bytesTransferred / s.totalBytes) * 100)}%`),
          reject, resolve);
      });
      const url = await getDownloadURL(r);
      await updateDoc(doc(db, "ideas", idea.id), {
        attachments: arrayUnion({ name: file.name, url, path, size: file.size, type: file.type || "", by: S.member.name, at: Date.now() }),
        updatedAt: serverTimestamp(),
      });
    } catch (err) { console.error(err); toast("Erro ao enviar " + file.name); }
    row.remove();
  }
}

async function removeFile(idx) {
  const idea = curIdea();
  const att = (idea.attachments || [])[idx];
  if (!att || !confirm(`Remover o anexo "${att.name}"?`)) return;
  try { await deleteObject(ref(storage, att.path)); } catch (e) { console.warn(e); }
  try { await updateDoc(doc(db, "ideas", idea.id), { attachments: arrayRemove(att), updatedAt: serverTimestamp() }); }
  catch (err) { errH(err); }
}

async function addComment() {
  const inp = $("#d-comment-input");
  const text = inp.value.trim();
  const idea = curIdea();
  if (!text || !idea) return;
  inp.value = "";
  try {
    await addDoc(collection(db, "ideas", idea.id, "comments"), {
      text, authorUid: uid(), authorName: S.member.name, createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, "ideas", idea.id), { commentCount: increment(1), updatedAt: serverTimestamp() });
  } catch (err) { errH(err); inp.value = text; }
}

async function deleteComment(cid) {
  const idea = curIdea();
  if (!confirm("Apagar este comentário?")) return;
  try {
    await deleteDoc(doc(db, "ideas", idea.id, "comments", cid));
    await updateDoc(doc(db, "ideas", idea.id), { commentCount: increment(-1) });
  } catch (err) { errH(err); }
}

async function deleteIdea() {
  const idea = curIdea();
  if (!idea) return;
  if (!confirm(`Excluir a ideia "${idea.title}"?\n\nIsso apaga também os comentários, tarefas e anexos dela, e não pode ser desfeito.`)) return;
  try {
    const batch = writeBatch(db);
    (await getDocs(collection(db, "ideas", idea.id, "comments"))).forEach((d) => batch.delete(d.ref));
    S.tasks.filter((t) => t.ideaId === idea.id).forEach((t) => batch.delete(doc(db, "tasks", t.id)));
    batch.delete(doc(db, "ideas", idea.id));
    await batch.commit();
    for (const a of idea.attachments || []) { try { await deleteObject(ref(storage, a.path)); } catch (e) { /* ignora */ } }
    closeIdea();
    toast("Ideia excluída.");
  } catch (err) { errH(err); }
}

// ---------- Tarefas ----------
function taskRow(t, showIdea) {
  const overdue = !t.done && t.dueDate && t.dueDate < todayStr();
  const idea = t.ideaId ? S.ideas.find((i) => i.id === t.ideaId) : null;
  return `
  <div class="task ${t.done ? "done" : ""}">
    <input type="checkbox" ${t.done ? "checked" : ""} data-action="toggle-task" data-tid="${t.id}">
    <div class="task-main">
      <span class="task-title">${esc(t.title)}</span>
      <span class="task-meta small">
        <span class="who">👤 ${esc(memberName(t.assigneeUid))}</span>
        ${t.dueDate ? `<span class="${overdue ? "overdue" : ""}">📅 ${fmtDue(t.dueDate)}${overdue ? " (atrasada)" : ""}</span>` : ""}
        ${showIdea && idea ? `<button class="link-btn small" data-action="open-idea" data-id="${idea.id}">💡 ${esc(idea.title)}</button>` : ""}
      </span>
    </div>
    <button class="icon-btn sm" data-action="delete-task" data-tid="${t.id}" title="Excluir">✕</button>
  </div>`;
}

function tasksShell() {
  const tf = S.taskFilters;
  return `
  <div class="page-head">
    <div><h1>Tarefas</h1><p class="muted" id="tasks-count"></p></div>
    <button class="btn primary" data-action="new-task">+ Nova tarefa</button>
  </div>
  <div class="toolbar">
    <select data-change="task-filter" data-key="who">
      ${optionList([["minhas", "Minhas tarefas"], ["todas", "Tarefas de todos"]], tf.who, (x) => x[0], (x) => x[1])}
    </select>
    <select data-change="task-filter" data-key="state">
      ${optionList([["pendentes", "Pendentes"], ["concluidas", "Concluídas"], ["todas", "Todas"]], tf.state, (x) => x[0], (x) => x[1])}
    </select>
  </div>
  <div id="task-list" class="task-list card"></div>`;
}

function renderTasks() {
  const el = $("#task-list");
  if (!el) return;
  const tf = S.taskFilters;
  const list = S.tasks.filter((t) =>
    (tf.who === "todas" || t.assigneeUid === uid()) &&
    (tf.state === "todas" || (tf.state === "pendentes" ? !t.done : t.done)));
  list.sort((a, b) => (a.done - b.done) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  $("#tasks-count").textContent = `${list.length} tarefa${list.length === 1 ? "" : "s"}`;
  el.innerHTML = list.length ? list.map((t) => taskRow(t, true)).join("") : `<div class="empty"><p class="muted">Nada por aqui. 🎉</p></div>`;
}

function openNewTask(ideaId = "") {
  openDialog(`
    <form id="new-task-form" class="dialog-card">
      <div class="dialog-head"><h2>Nova tarefa</h2><button type="button" class="icon-btn" data-action="close-dialog">✕</button></div>
      <label>O que precisa ser feito<input name="title" required maxlength="160"></label>
      <label>Ideia relacionada<select name="idea"><option value="">— Sem ideia —</option>${optionList(S.ideas, ideaId, (i) => i.id, (i) => i.title)}</select></label>
      <div class="grid-2">
        <label>Responsável<select name="assignee">${optionList(S.members, uid(), (m) => m.id, (m) => m.name)}</select></label>
        <label>Prazo<input name="due" type="date"></label>
      </div>
      <div class="dialog-actions"><button type="button" class="btn" data-action="close-dialog">Cancelar</button><button class="btn primary">Criar tarefa</button></div>
    </form>`);
  $("#new-task-form [name=title]").focus();
}

async function createTask({ title, ideaId, assigneeUid, dueDate }) {
  try {
    await addDoc(collection(db, "tasks"), {
      title, ideaId: ideaId || null, assigneeUid, dueDate: dueDate || null, done: false,
      createdBy: uid(), createdAt: serverTimestamp(),
    });
    if (ideaId) await updateDoc(doc(db, "ideas", ideaId), { updatedAt: serverTimestamp() });
    return true;
  } catch (err) { errH(err); return false; }
}

async function toggleTask(tid) {
  const t = S.tasks.find((x) => x.id === tid);
  if (!t) return;
  try { await updateDoc(doc(db, "tasks", tid), { done: !t.done, doneAt: !t.done ? serverTimestamp() : null }); }
  catch (err) { errH(err); }
}
async function deleteTask(tid) {
  const t = S.tasks.find((x) => x.id === tid);
  if (!t || !confirm(`Excluir a tarefa "${t.title}"?`)) return;
  try { await deleteDoc(doc(db, "tasks", tid)); } catch (err) { errH(err); }
}

// ---------- Equipe ----------
function teamShell() {
  const admin = S.member?.role === "admin";
  return `
  <div class="page-head"><div><h1>Equipe</h1><p class="muted">Quem tem acesso à plataforma</p></div></div>
  <div class="team-grid">
    <div class="card"><h3>Membros</h3><div id="members-list"></div></div>
    <div class="card">
      <h3>Convidar pessoas</h3>
      ${admin ? `
        <form id="invite-form" class="inline-form">
          <input id="invite-email" type="email" placeholder="email@da-pessoa.com" required>
          <button class="btn primary sm">Convidar</button>
        </form>
        <p class="muted small">Depois de convidar, envie o link abaixo. A pessoa clica em <em>Criar conta</em> usando o mesmo e-mail.</p>
        <div class="link-box"><code>${esc(appUrl())}</code><button class="btn sm" data-action="copy-link">Copiar</button></div>`
      : `<p class="muted small">Só administradores podem convidar pessoas.</p>`}
      <h4>Convites pendentes</h4>
      <div id="invites-list"></div>
    </div>
  </div>`;
}

function renderTeam() {
  const el = $("#members-list");
  if (!el) return;
  const admin = S.member?.role === "admin";
  el.innerHTML = S.members.map((m) => `
    <div class="member">
      <span class="avatar">${esc(initials(m.name))}</span>
      <div class="member-info"><strong>${esc(m.name)}${m.id === uid() ? " (você)" : ""}</strong><span class="muted small">${esc(m.email)}</span></div>
      ${admin && m.id !== uid()
        ? `<select data-change="role" data-uid="${m.id}">${optionList([["admin", "Administrador"], ["member", "Membro"]], m.role, (x) => x[0], (x) => x[1])}</select>
           <button class="icon-btn sm" data-action="remove-member" data-uid="${m.id}" title="Remover acesso">✕</button>`
        : `<span class="badge ${m.role === "admin" ? "pr-3" : "svc"}">${m.role === "admin" ? "Administrador" : "Membro"}</span>`}
    </div>`).join("");

  const memberEmails = new Set(S.members.map((m) => m.email));
  const pending = S.invites.filter((i) => !memberEmails.has(i.id));
  $("#invites-list").innerHTML = pending.length
    ? pending.map((i) => `
      <div class="member">
        <span class="avatar ghost">✉</span>
        <div class="member-info"><strong>${esc(i.id)}</strong><span class="muted small">Convidado por ${esc(i.invitedByName || "—")} · aguardando cadastro</span></div>
        ${admin ? `<button class="icon-btn sm" data-action="remove-invite" data-email="${esc(i.id)}" title="Cancelar convite">✕</button>` : ""}
      </div>`).join("")
    : `<p class="muted small">Nenhum convite pendente.</p>`;
}

async function invite() {
  const inp = $("#invite-email");
  const email = inp.value.trim().toLowerCase();
  if (!email) return;
  if (S.members.some((m) => m.email === email)) { toast("Essa pessoa já faz parte da equipe."); return; }
  try {
    await setDoc(doc(db, "invites", email), { invitedBy: uid(), invitedByName: S.member.name, createdAt: serverTimestamp() });
    inp.value = "";
    toast("Convite criado! Agora envie o link para a pessoa.");
  } catch (err) { errH(err); }
}

async function removeMember(memberUid) {
  const m = S.members.find((x) => x.id === memberUid);
  if (!m || !confirm(`Remover o acesso de ${m.name}?`)) return;
  try {
    await deleteDoc(doc(db, "members", memberUid));
    try { await deleteDoc(doc(db, "invites", m.email)); } catch (e) { /* sem convite */ }
    toast("Acesso removido.");
  } catch (err) { errH(err); }
}

async function removeInvite(email) {
  if (!confirm(`Cancelar o convite de ${email}?`)) return;
  try { await deleteDoc(doc(db, "invites", email)); } catch (err) { errH(err); }
}

// ---------- Diálogo genérico ----------
function openDialog(html) {
  const d = $("#dialog");
  d.innerHTML = html;
  d.hidden = false;
  document.body.classList.add("no-scroll");
}
function closeDialog() {
  const d = $("#dialog");
  if (!d) return;
  d.hidden = true;
  d.innerHTML = "";
  if (!S.openIdeaId) document.body.classList.remove("no-scroll");
}

// ---------- Eventos (delegação) ----------
const actions = {
  nav: (el) => { closeMenu(); switchView(el.dataset.view); },
  logout: () => { closeMenu(); signOut(auth); },
  retry: () => auth.currentUser && bootstrap(auth.currentUser).catch((e) => { console.error(e); toast("Ainda sem convite."); }),
  "user-menu": () => { const m = $("#user-menu"); m.hidden = !m.hidden; },
  rename: async () => {
    closeMenu();
    const n = prompt("Seu nome:", S.member.name);
    if (n && n.trim()) {
      try { await updateDoc(doc(db, "members", uid()), { name: n.trim() }); toast("Nome atualizado."); }
      catch (err) { errH(err); }
    }
  },
  "filter-service": (el) => { S.filters.service = el.dataset.svc; renderIdeas(); },
  "new-idea": () => openNewIdea(),
  "open-idea": (el) => openIdea(el.dataset.id),
  vote: (el) => toggleVote(el.dataset.id),
  backdrop: (el, e) => {
    if (e.target !== el) return;
    if (el.id === "dialog") closeDialog();
    else if (!S.textDirty || confirm("Descartar as alterações não salvas?")) closeIdea();
  },
  "close-idea": () => { if (!S.textDirty || confirm("Descartar as alterações não salvas?")) closeIdea(); },
  "close-dialog": () => closeDialog(),
  "save-text": () => saveText(),
  "discard-text": () => fillEditors(true),
  "toggle-item": (el) => toggleItem(el.dataset.item),
  "remove-item": (el) => removeItem(el.dataset.item),
  "remove-file": (el) => removeFile(Number(el.dataset.idx)),
  "delete-comment": (el) => deleteComment(el.dataset.cid),
  "toggle-task": (el) => toggleTask(el.dataset.tid),
  "delete-task": (el) => deleteTask(el.dataset.tid),
  "delete-idea": () => deleteIdea(),
  "new-task": () => openNewTask(),
  "remove-member": (el) => removeMember(el.dataset.uid),
  "remove-invite": (el) => removeInvite(el.dataset.email),
  "copy-link": () => navigator.clipboard.writeText(appUrl()).then(() => toast("Link copiado!")),
};
function closeMenu() { const m = $("#user-menu"); if (m) m.hidden = true; }

document.addEventListener("click", (e) => {
  if (!e.target.closest(".user-box")) closeMenu();
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el, e);
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "f-q") { S.filters.q = t.value; renderIdeas(); }
  if (t.id === "d-title" || t.id === "d-desc") { S.textDirty = true; $("#d-save-row").hidden = false; }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  const kind = t.dataset.change;
  if (kind === "filter") { S.filters[t.dataset.key] = t.value; renderIdeas(); }
  else if (kind === "task-filter") { S.taskFilters[t.dataset.key] = t.value; renderTasks(); }
  else if (kind === "idea-field") setIdeaField(t.dataset.field, t.value);
  else if (kind === "upload") { uploadFiles([...t.files]); t.value = ""; }
  else if (kind === "role") {
    updateDoc(doc(db, "members", t.dataset.uid), { role: t.value }).then(() => toast("Função atualizada.")).catch(errH);
  }
});

document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "auth-form") return; // tratado acima
  e.preventDefault();
  if (f.id === "new-idea-form") createIdea(f);
  else if (f.id === "d-item-form") addItem();
  else if (f.id === "d-comment-form") addComment();
  else if (f.id === "invite-form") invite();
  else if (f.id === "d-task-form") {
    const fd = new FormData(f);
    const ok = await createTask({ title: String(fd.get("title")).trim(), ideaId: S.openIdeaId, assigneeUid: fd.get("assignee"), dueDate: fd.get("due") });
    if (ok) { f.title.value = ""; f.due.value = ""; }
  } else if (f.id === "new-task-form") {
    const fd = new FormData(f);
    const ok = await createTask({ title: String(fd.get("title")).trim(), ideaId: fd.get("idea"), assigneeUid: fd.get("assignee"), dueDate: fd.get("due") });
    if (ok) { closeDialog(); toast("Tarefa criada!"); }
  }
});

document.addEventListener("keydown", (e) => {
  if (e.target.id === "d-comment-input" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addComment(); }
  if (e.target.id === "d-title" && e.key === "Enter") { e.preventDefault(); saveText(); }
  if (e.key === "Escape") {
    if (!$("#dialog").hidden) closeDialog();
    else if (S.openIdeaId && (!S.textDirty || confirm("Descartar as alterações não salvas?"))) closeIdea();
  }
});
