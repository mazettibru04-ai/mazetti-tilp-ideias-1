// =============================================================
//  Mazetti & Tilp · Plataforma da empresa — arquivo principal
//  Login, carregamento dos dados em tempo real, menu, rotas e temas.
// =============================================================
import {
  configured, auth, db, OWNER_EMAILS,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile,
  sendPasswordResetEmail, signOut,
  doc, getDoc, setDoc, updateDoc, collection, query, orderBy, onSnapshot, serverTimestamp
} from "./js/firebase.js";
import {
  S, actions, changes, inputs, forms, renderHooks, $, $$, esc, icon, toast, errH, uid, initials,
  setRenderFn, scheduleRender, closeDialog, isOverdue, productAlerts
} from "./js/core.js";

import painel from "./js/modulos/painel.js";
import ideias, { closeIdeaIfAllowed } from "./js/modulos/ideias.js";
import tarefas from "./js/modulos/tarefas.js";
import clientes from "./js/modulos/clientes.js";
import reunioes, { startPresence, stopPresence } from "./js/modulos/reunioes.js";
import faturamento, { generateRecurring } from "./js/modulos/faturamento.js";
import gestao from "./js/modulos/gestao.js";
import estoque from "./js/modulos/estoque.js";
import equipe from "./js/modulos/equipe.js";
import config, { applyTheme } from "./js/modulos/config.js";
import { listenChat, unreadCount } from "./js/modulos/chat.js";

// Áreas na ordem do menu lateral
const MODULES = [painel, ideias, tarefas, clientes, reunioes, faturamento, gestao, estoque, equipe];
const ALL = Object.fromEntries([...MODULES, config].map((m) => [m.id, m]));

// ---------- Ícones estáticos do HTML ----------
$$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon, 20)));

function show(which) {
  for (const id of ["setup", "loading", "auth", "blocked", "app"]) {
    const el = $("#screen-" + id);
    if (el) el.hidden = id !== which;
  }
}

// =============================================================
//  LOGIN
// =============================================================
let authMode = "login";
function setAuthMode(m) {
  authMode = m;
  $("#auth-name-row").hidden = m !== "signup";
  $("#auth-pass-row").hidden = m === "reset";
  $("#auth-pass").autocomplete = m === "signup" ? "new-password" : "current-password";
  $("#auth-submit").textContent = { login: "Entrar", signup: "Criar conta", reset: "Enviar link de redefinição" }[m];
  $$(".tabs [data-auth-mode]").forEach((b) => b.classList.toggle("active", b.dataset.authMode === m));
  $("#auth-error").textContent = "";
  $("#auth-error").classList.remove("ok");
}
$$("[data-auth-mode]").forEach((b) => b.addEventListener("click", () => setAuthMode(b.dataset.authMode)));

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
  const btn = $("#auth-submit"), msg = $("#auth-error");
  msg.textContent = ""; msg.classList.remove("ok");
  btn.disabled = true;
  try {
    if (authMode === "login") await signInWithEmailAndPassword(auth, email, pass);
    else if (authMode === "signup") {
      if (!name) throw { code: "custom/name" };
      S.pendingName = name;
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
    } else {
      await sendPasswordResetEmail(auth, email);
      msg.textContent = "Pronto! Enviamos um link para o seu e-mail.";
      msg.classList.add("ok");
    }
  } catch (err) { msg.textContent = authMsg(err); }
  btn.disabled = false;
});

if (!configured) show("setup");
else {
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

/** Garante que o usuário é membro (dono ou convidado) e abre a plataforma. */
async function bootstrap(user) {
  const email = (user.email || "").toLowerCase();
  const mRef = doc(db, "members", user.uid);
  let snap = await getDoc(mRef);
  if (!snap.exists()) {
    let role = null;
    if (OWNER_EMAILS.map((e) => e.toLowerCase()).includes(email)) role = "admin";
    else { try { if ((await getDoc(doc(db, "invites", email))).exists()) role = "member"; } catch (e) { /* sem convite */ } }
    if (!role) { showBlocked(email); return; }
    await setDoc(mRef, { name: user.displayName || S.pendingName || email.split("@")[0], email, role, createdAt: serverTimestamp() });
    snap = await getDoc(mRef);
  }
  S.member = { id: user.uid, ...snap.data() };
  if (S.member.theme || S.member.mode) applyTheme(S.member.theme, S.member.mode, false);
  startListeners();
  startPresence();
  show("app");
  buildSidebar();
  renderHeader();
  route();
}
function showBlocked(email) { $("#blocked-email").textContent = email || ""; show("blocked"); }

// =============================================================
//  DADOS EM TEMPO REAL
// =============================================================
const data = (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });
function listen(key, q, after) {
  S.unsubs.push(onSnapshot(q, (s) => {
    S[key] = s.docs.map(data);
    S.loaded[key] = true;
    after?.();
    scheduleRender();
  }, errH));
}
function startListeners() {
  // coleções da versão 1 (não mudam)
  listen("ideas", query(collection(db, "ideas"), orderBy("updatedAt", "desc")));
  listen("tasks", query(collection(db, "tasks"), orderBy("createdAt", "desc")));
  listen("invites", collection(db, "invites"));
  listen("members", query(collection(db, "members"), orderBy("name")), () => {
    const me = S.members.find((m) => m.id === uid());
    if (me) S.member = me;
    else if (S.member) { signOut(auth); toast("Seu acesso foi removido."); }
  });
  // coleções novas
  listen("clients", query(collection(db, "clients"), orderBy("name")));
  listen("products", collection(db, "products"), generateRecurring);
  listen("transactions", query(collection(db, "transactions"), orderBy("date", "desc")), generateRecurring);
  listen("meetings", query(collection(db, "meetings"), orderBy("start")));
  listen("goals", collection(db, "goals"));
  listen("companyDocs", query(collection(db, "companyDocs"), orderBy("createdAt", "desc")));
  listen("assets", query(collection(db, "assets"), orderBy("name")));
  S.unsubs.push(listenChat());
  S.unsubs.push(onSnapshot(doc(db, "rooms", "principal"), (s) => { S.room = s.exists() ? s.data() : { seats: {} }; scheduleRender(); }, errH));
  S.unsubs.push(onSnapshot(doc(db, "settings", "empresa"), (s) => { S.settings = s.exists() ? s.data() : {}; S.loaded.settings = true; scheduleRender(); }, errH));
}
function stopListeners() {
  stopPresence();
  S.unsubs.forEach((u) => u()); S.unsubs = [];
  ALL[S.route.view]?.unmount?.();
  mountedKey = "";
  closeDialog();
  for (const k of ["members", "invites", "ideas", "tasks", "clients", "products", "transactions", "meetings", "goals", "companyDocs", "assets", "chat"]) S[k] = [];
  S.loaded = {};
}

// =============================================================
//  MENU LATERAL, ROTAS E RENDERIZAÇÃO
// =============================================================
function buildSidebar() {
  $("#sb-nav").innerHTML = MODULES.map((m) => `
    <button class="sb-item" data-action="nav" data-view="${m.id}" title="${esc(m.title)}">
      <span class="sb-ic">${icon(m.icon, 20)}</span><span class="sb-label">${esc(m.title)}</span>
      <span class="sb-badge" id="badge-${m.id}" hidden></span>
    </button>`).join("");
}
function updateBadges() {
  const set = (id, n, tone = "") => {
    const b = $("#badge-" + id);
    if (!b) return;
    b.hidden = !n; b.textContent = n; b.className = "sb-badge " + tone;
  };
  set("tarefas", S.tasks.filter((t) => !t.done && t.assigneeUid === uid()).length);
  set("faturamento", S.transactions.filter((t) => t.type === "receita" && isOverdue(t)).length, "bad");
  set("clientes", productAlerts(7).length, "warn");
  const unread = unreadCount();
  if (unread) set("reunioes", unread, "chat");
  else set("reunioes", S.meetings.filter((m) => m.status === "agendada" && (m.start || "").slice(0, 10) === new Date().toLocaleDateString("sv-SE")).length);
}
function renderHeader() {
  if (!S.member) return;
  $("#me-name").textContent = S.member.name;
  $("#me-avatar").textContent = initials(S.member.name);
  $("#mode-btn").innerHTML = icon(document.documentElement.dataset.mode === "dark" ? "sun" : "moon", 20);
}

export function navigate(view, id = null) {
  const h = "#/" + view + (id ? "/" + id : "");
  if (location.hash === h) route(); else location.hash = h;
}
let mountedKey = "";
function route() {
  if (!S.member) return;
  const [, view = "painel", id = null] = (location.hash || "").split("/");
  const mod = ALL[view] || painel;
  const key = mod.id + "/" + (id || "");
  if (key !== mountedKey) {
    ALL[S.route.view]?.unmount?.();
    S.route = { view: mod.id, id };
    mountedKey = key;
    $("#view").innerHTML = `<div class="view-enter">${mod.mount(id)}</div>`;
    $("#page-title").textContent = mod.title;
    document.title = `${mod.title} · Mazetti & Tilp`;
    $$(".sb-item[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === mod.id));
    document.body.classList.remove("sidebar-open");
    window.scrollTo(0, 0);
  }
  render();
}
window.addEventListener("hashchange", route);

function render() {
  if (!S.member) return;
  ALL[S.route.view]?.render(S.route.id);
  renderHooks.forEach((fn) => fn());
  updateBadges();
  renderHeader();
}
setRenderFn(render);

// =============================================================
//  AÇÕES GLOBAIS
// =============================================================
Object.assign(actions, {
  nav: (el) => { closeMenu(); navigate(el.dataset.view, el.dataset.id || null); },
  logout: () => { closeMenu(); signOut(auth); },
  retry: () => auth.currentUser && bootstrap(auth.currentUser).catch(() => toast("Ainda sem convite.")),
  "user-menu": () => { const m = $("#user-menu"); m.hidden = !m.hidden; },
  rename: async () => {
    closeMenu();
    const n = prompt("Seu nome:", S.member.name);
    if (n && n.trim()) {
      try { await updateDoc(doc(db, "members", uid()), { name: n.trim() }); toast("Nome atualizado."); } catch (err) { errH(err); }
    }
  },
  "toggle-mode": () => {
    const mode = document.documentElement.dataset.mode === "dark" ? "light" : "dark";
    applyTheme(document.documentElement.dataset.theme, mode);
    renderHeader();
  },
  "toggle-sidebar": () => {
    const c = document.documentElement.classList.toggle("sb-collapsed");
    try { localStorage.setItem("mt-sidebar", c ? "collapsed" : ""); } catch (e) {}
  },
  "open-sidebar": () => document.body.classList.add("sidebar-open"),
  "close-sidebar": () => document.body.classList.remove("sidebar-open"),
  "close-dialog": () => closeDialog(),
  backdrop: (el, e) => {
    if (e.target !== el) return;
    if (el.id === "dialog") closeDialog();
    else closeIdeaIfAllowed();
  },
});
function closeMenu() { const m = $("#user-menu"); if (m) m.hidden = true; }

// Delegação de eventos: cada elemento diz qual ação chama (data-action, data-change...)
document.addEventListener("click", (e) => {
  if (!e.target.closest(".user-box")) closeMenu();
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el, e);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-change]");
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el, e);
});
document.addEventListener("input", (e) => {
  const el = e.target.closest("[data-input]");
  if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, e);
});
document.addEventListener("submit", (e) => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  forms[f.dataset.form]?.(f, e);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#dialog").hidden) closeDialog();
  else if (!$("#idea-modal").hidden) closeIdeaIfAllowed();
  else document.body.classList.remove("sidebar-open");
});
