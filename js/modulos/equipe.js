// =============================================================
//  EQUIPE (mesmas coleções "members" e "invites" da versão 1)
// =============================================================
import { db, doc, setDoc, updateDoc, deleteDoc, serverTimestamp } from "../firebase.js";
import { S, actions, changes, forms, $, esc, icon, toast, errH, uid, initials, optionList } from "../core.js";

const appUrl = () => location.origin + location.pathname;

export default {
  id: "equipe", title: "Equipe", icon: "equipe",
  mount() {
    const admin = S.member?.role === "admin";
    return `
    <div class="page-head"><div><h2>Equipe</h2><p class="muted">Quem tem acesso à plataforma</p></div></div>
    <div class="grid-2col">
      <section class="card"><h3>Membros</h3><div id="members-list"></div></section>
      <section class="card">
        <h3>Convidar pessoas</h3>
        ${admin ? `
          <form data-form="invite" class="inline-form">
            <input name="email" type="email" placeholder="email@da-pessoa.com" required>
            <button class="btn primary sm">Convidar</button>
          </form>
          <p class="muted small">Depois de convidar, envie o link abaixo. A pessoa clica em <em>Criar conta</em> usando o mesmo e-mail.</p>
          <div class="link-box"><code>${esc(appUrl())}</code><button class="btn sm" data-action="copy-app-link">${icon("copy", 14)} Copiar</button></div>`
        : `<p class="muted small">Só administradores podem convidar pessoas.</p>`}
        <h4 class="mt">Convites pendentes</h4>
        <div id="invites-list"></div>
      </section>
    </div>`;
  },
  render() {
    const admin = S.member?.role === "admin";
    $("#members-list").innerHTML = S.members.map((m) => `
      <div class="member">
        <span class="avatar">${esc(initials(m.name))}</span>
        <div class="member-info"><strong>${esc(m.name)}${m.id === uid() ? " (você)" : ""}</strong><span class="muted small">${esc(m.email)}</span></div>
        ${admin && m.id !== uid()
          ? `<select data-change="member-role" data-uid="${m.id}">${optionList([["admin", "Administrador"], ["member", "Membro"]], m.role, (x) => x[0], (x) => x[1])}</select>
             <button class="icon-btn sm" data-action="remove-member" data-uid="${m.id}" title="Remover acesso">${icon("x", 14)}</button>`
          : `<span class="badge ${m.role === "admin" ? "tone-accent" : ""}">${m.role === "admin" ? "Administrador" : "Membro"}</span>`}
      </div>`).join("");
    const emails = new Set(S.members.map((m) => m.email));
    const pending = S.invites.filter((i) => !emails.has(i.id));
    $("#invites-list").innerHTML = pending.length ? pending.map((i) => `
      <div class="member">
        <span class="avatar ghost">${icon("mail", 14)}</span>
        <div class="member-info"><strong>${esc(i.id)}</strong><span class="muted small">Convidado por ${esc(i.invitedByName || "—")} · aguardando cadastro</span></div>
        ${admin ? `<button class="icon-btn sm" data-action="remove-invite" data-email="${esc(i.id)}" title="Cancelar convite">${icon("x", 14)}</button>` : ""}
      </div>`).join("") : `<p class="muted small">Nenhum convite pendente.</p>`;
  },
};

Object.assign(forms, {
  invite: async (f) => {
    const email = f.email.value.trim().toLowerCase();
    if (!email) return;
    if (S.members.some((m) => m.email === email)) { toast("Essa pessoa já faz parte da equipe."); return; }
    try {
      await setDoc(doc(db, "invites", email), { invitedBy: uid(), invitedByName: S.member.name, createdAt: serverTimestamp() });
      f.email.value = "";
      toast("Convite criado! Agora envie o link para a pessoa.");
    } catch (err) { errH(err); }
  },
});
Object.assign(actions, {
  "copy-app-link": () => navigator.clipboard.writeText(appUrl()).then(() => toast("Link copiado!")),
  "remove-member": async (el) => {
    const m = S.members.find((x) => x.id === el.dataset.uid);
    if (!m || !confirm(`Remover o acesso de ${m.name}?`)) return;
    try {
      await deleteDoc(doc(db, "members", m.id));
      try { await deleteDoc(doc(db, "invites", m.email)); } catch (e) { /* sem convite */ }
      toast("Acesso removido.");
    } catch (err) { errH(err); }
  },
  "remove-invite": async (el) => {
    if (!confirm(`Cancelar o convite de ${el.dataset.email}?`)) return;
    try { await deleteDoc(doc(db, "invites", el.dataset.email)); } catch (err) { errH(err); }
  },
});
Object.assign(changes, {
  "member-role": (el) => updateDoc(doc(db, "members", el.dataset.uid), { role: el.value }).then(() => toast("Função atualizada.")).catch(errH),
});
