# Mazetti & Tilp · Central de Ideias

Plataforma interna para registrar e discutir ideias da empresa.

**O que ela tem**
- Login com e-mail e senha. Os dois sócios viram **administradores** automaticamente.
- Convites: o administrador convida outras pessoas pelo e-mail (aba **Equipe**).
- Ideias com título, descrição, serviço (Sistemas · Posicionamento no Google · Páginas web · Outros), status, prioridade e votos.
- Lista "O que vai ter nesta ideia" (itens que podem ser marcados como feitos).
- Comentários para discutir cada ideia.
- Anexos (imagens e arquivos até 10 MB).
- Tarefas com responsável e prazo, ligadas à ideia ou soltas (aba **Tarefas**).
- Busca e filtros por serviço, status e prioridade. Tudo atualiza em tempo real para os dois.

---

## Como colocar no ar (≈ 20 minutos)

### 1. Criar o projeto no Firebase
1. Acesse https://console.firebase.google.com e clique em **Adicionar projeto** (ex.: `mazetti-tilp`).
2. Na tela inicial do projeto, clique no ícone **Web `</>`** para registrar um app. Dê um nome e **não** marque o Firebase Hosting.
3. O Firebase mostra um bloco `firebaseConfig = { ... }`. Copie esses valores para o arquivo **`firebase-config.js`**.
4. No mesmo arquivo, troque os e-mails em `OWNER_EMAILS` pelos seus e do seu sócio.

### 2. Ativar o login
**Authentication → Começar → Método de login → E-mail/senha → Ativar → Salvar.**

### 3. Criar o banco de dados (Firestore)
1. **Firestore Database → Criar banco de dados** → modo de produção → local `eur3 (Europe)`.
2. Abra a aba **Regras**, apague o que estiver lá e cole o conteúdo de **`firestore.rules`**.
3. ⚠️ Troque os dois e-mails dentro do arquivo de regras pelos mesmos de `OWNER_EMAILS` (em minúsculas). Clique em **Publicar**.

### 4. Ativar os anexos (Storage)
1. O Storage do Firebase exige o plano **Blaze** (pago conforme o uso), mas ele mantém uma cota gratuita. Para um uso interno de duas ou três pessoas, o normal é não pagar nada. Recomendo criar um **alerta de orçamento** (ex.: 1 €) em Google Cloud → Faturamento → Orçamentos e alertas.
2. **Storage → Começar** → escolha uma região na Europa.
3. Aba **Regras** → cole o conteúdo de **`storage.rules`** → **Publicar**. Se o console pedir permissão para as regras consultarem o Firestore, clique em **Conceder**.

> Se preferir não ativar o Blaze agora, a plataforma funciona normalmente; só o envio de anexos vai dar erro.

### 5. Publicar no GitHub Pages
1. Crie um repositório no GitHub (ex.: `mazetti-tilp-ideias`) e envie todos os arquivos desta pasta.
2. **Settings → Pages → Branch: `main` / pasta `/ (root)` → Save.** Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/mazetti-tilp-ideias/`.
3. Volte ao Firebase: **Authentication → Configurações → Domínios autorizados → Adicionar domínio** → `SEU-USUARIO.github.io`.

### 6. Primeiro acesso
- Você e seu sócio abrem o link, clicam em **Criar conta** e usam os e-mails da lista. Pronto, os dois entram como administradores.
- Para chamar mais alguém: aba **Equipe → Convidar** → envie o link → a pessoa cria a conta com o mesmo e-mail.

---

## Testar no computador antes de publicar
Os arquivos precisam ser abertos por um servidor local (não funcionam com duplo clique):

```bash
cd pasta-do-projeto
python -m http.server 8000
```
Abra http://localhost:8000 (o `localhost` já vem autorizado no Firebase).

## Arquivos
| Arquivo | Para que serve |
|---|---|
| `index.html` | Estrutura das telas |
| `styles.css` | Visual |
| `app.js` | Toda a lógica (login, ideias, comentários, tarefas, equipe) |
| `firebase-config.js` | **Seus dados do Firebase e e-mails dos sócios** |
| `firestore.rules` | Segurança do banco (só membros acessam) |
| `storage.rules` | Segurança dos anexos |
