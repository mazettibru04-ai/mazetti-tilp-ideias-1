// =============================================================
//  CONFIGURAÇÕES: tema e modo (salvos por usuário) e dados da empresa
//  (link fixo da sala de reunião, nome da sala do Jitsi).
// =============================================================
import { db, doc, updateDoc, setDoc, serverTimestamp } from "../firebase.js";
import { S, actions, forms, changes, $, esc, icon, toast, errH, uid, rid, scheduleRender } from "../core.js";

export const THEMES = [
  { id: "premium", name: "Escuro premium", desc: "Grafite com detalhes dourados", sw: ["#0b0e14", "#151a24", "#d4a64a"] },
  { id: "marinho", name: "Azul-marinho e turquesa", desc: "Corporativo e confiável", sw: ["#0d1b2e", "#13294a", "#14b8a6"] },
  { id: "minimal", name: "Claro minimalista", desc: "Preto, branco e cinza", sw: ["#ffffff", "#f4f4f5", "#18181b"] },
  { id: "verde", name: "Verde", desc: "Natural e calmo", sw: ["#f3f8f5", "#ffffff", "#16a34a"] },
  { id: "roxo", name: "Roxo (versão 1)", desc: "O visual original da Central", sw: ["#f5f6fa", "#ffffff", "#4f46e5"] },
];

/** Aplica tema/modo na página e, se pedir, salva no perfil do usuário. */
export function applyTheme(theme, mode, save = true) {
  const root = document.documentElement;
  if (theme) root.dataset.theme = theme;
  if (mode) root.dataset.mode = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue("--bg").trim() || "#0b0e14";
  try { localStorage.setItem("mt-theme", JSON.stringify({ theme: root.dataset.theme, mode: root.dataset.mode })); } catch (e) {}
  if (save && uid()) updateDoc(doc(db, "members", uid()), { theme: root.dataset.theme, mode: root.dataset.mode }).catch(errH);
}

/** Nome da sala fixa do Jitsi (criado uma vez e guardado nas configurações). */
export async function ensureJitsiRoom() {
  if (S.settings.jitsiRoom) return S.settings.jitsiRoom;
  const room = "MazettiTilp-Sala-" + rid() + rid().slice(0, 4);
  await setDoc(doc(db, "settings", "empresa"), { jitsiRoom: room, updatedAt: serverTimestamp() }, { merge: true });
  S.settings.jitsiRoom = room;
  return room;
}
/** Link da sala principal: link fixo (Zoom/Meet) se escolhido, senão Jitsi. */
export function mainRoomLink() {
  if (S.settings.useFixedLink && S.settings.meetingLink) return S.settings.meetingLink;
  return S.settings.jitsiRoom ? `https://meet.jit.si/${S.settings.jitsiRoom}` : "";
}

export default {
  id: "config", title: "Configurações", icon: "config",
  mount() {
    return `
    <div class="page-head"><div><h2>Configurações</h2><p class="muted">Aparência e dados da empresa</p></div></div>
    <div class="grid-2col">
      <section class="card">
        <h3>Aparência <span class="muted small">(salva só para você)</span></h3>
        <div class="theme-grid" id="theme-grid"></div>
        <div class="mode-switch" id="mode-switch"></div>
      </section>
      <section class="card">
        <h3>Sala de reuniões</h3>
        <p class="muted small">Por padrão a sala usa o <strong>Jitsi Meet</strong> (gratuito, sem limite de tempo, abre numa aba nova). Se preferirem, colem aqui o link fixo da sala de Zoom ou Google Meet de vocês.</p>
        <form data-form="settings" class="stack">
          <label class="field"><span>Link fixo (Zoom / Google Meet)</span><input name="meetingLink" type="url" placeholder="https://meet.google.com/abc-defg-hij"></label>
          <label class="check"><input type="checkbox" name="useFixedLink"> Usar o link fixo no lugar do Jitsi</label>
          <label class="field"><span>Nome da sala do Jitsi</span><input name="jitsiRoom" placeholder="Gerado automaticamente"></label>
          <div><button class="btn primary">Salvar</button></div>
        </form>
      </section>
    </div>`;
  },
  render() {
    const cur = document.documentElement.dataset.theme, mode = document.documentElement.dataset.mode;
    $("#theme-grid").innerHTML = THEMES.map((t) => `
      <button class="theme-card ${t.id === cur ? "active" : ""}" data-action="pick-theme" data-theme="${t.id}">
        <span class="swatches">${t.sw.map((c) => `<i style="background:${c}"></i>`).join("")}</span>
        <strong>${esc(t.name)}</strong><span class="muted small">${esc(t.desc)}</span>
      </button>`).join("");
    $("#mode-switch").innerHTML = `
      <button class="seg ${mode === "light" ? "active" : ""}" data-action="pick-mode" data-mode="light">${icon("sun", 16)} Claro</button>
      <button class="seg ${mode === "dark" ? "active" : ""}" data-action="pick-mode" data-mode="dark">${icon("moon", 16)} Escuro</button>`;
    // preenche o formulário só quando ninguém está digitando nele
    const f = document.querySelector('[data-form="settings"]');
    if (f && !f.contains(document.activeElement)) {
      f.meetingLink.value = S.settings.meetingLink || "";
      f.useFixedLink.checked = !!S.settings.useFixedLink;
      f.jitsiRoom.value = S.settings.jitsiRoom || "";
    }
  },
};

Object.assign(actions, {
  "pick-theme": (el) => { applyTheme(el.dataset.theme, null); scheduleRender(); toast("Tema aplicado."); },
  "pick-mode": (el) => { applyTheme(null, el.dataset.mode); scheduleRender(); },
});
Object.assign(forms, {
  settings: async (f) => {
    const room = f.jitsiRoom.value.trim().replace(/[^\w\-]+/g, "-");
    try {
      await setDoc(doc(db, "settings", "empresa"), {
        meetingLink: f.meetingLink.value.trim(),
        useFixedLink: f.useFixedLink.checked,
        ...(room ? { jitsiRoom: room } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      toast("Configurações salvas.");
    } catch (err) { errH(err); }
  },
});
