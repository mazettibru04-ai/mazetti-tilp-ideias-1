# Mazetti & Tilp · Plataforma da empresa (versão 2)

A Central de Ideias virou a plataforma da empresa. **O login, os usuários e os dados continuam os mesmos.** Ideias, tarefas, checklists, comentários e equipe ficam exatamente como estavam. Só foram acrescentadas áreas novas.

## Áreas
| Área | Para que serve |
|---|---|
| **Painel** | Resumo da empresa: clientes ativos, receita recorrente, faturamento, cobranças vencidas, reuniões, tarefas, metas |
| **Ideias / Tarefas / Equipe** | As mesmas da versão 1. As tarefas agora também podem ser ligadas a um cliente |
| **Clientes** | CRM com a ficha completa, os produtos e serviços, os contratos, a linha do tempo e quanto cada cliente já investiu |
| **Reuniões** | Sala virtual com cadeiras em tempo real, agenda, convite pelo WhatsApp e ata |
| **Faturamento** | Receitas e despesas, cobranças automáticas das assinaturas e visão do mês |
| **Gestão** | Metas, documentos da empresa e números de 12 meses |
| **Estoque** | Equipamentos: com quem está cada um, movimentações, manutenções e garantias |
| **Configurações** | 5 temas, modo claro/escuro (salvos por usuário) e link da sala de reunião |

---

## Como publicar (≈ 10 minutos)

### 1. Atualizar as regras do Firebase (obrigatório)
Sem este passo, as áreas novas mostram "Sem permissão".
1. Abra https://console.firebase.google.com e entre no projeto **central-de-ideas**.
2. Vá em **Firestore Database → Regras**, apague tudo, cole o conteúdo de `firestore.rules` e clique em **Publicar**.
   Os e-mails de vocês dois já estão no arquivo.
3. Para os anexos, ative o plano **Blaze** (Engrenagem → Uso e faturamento). Ele tem uma cota gratuita, e para o uso de vocês o normal é não pagar nada. Recomendo criar um alerta de orçamento de 1 € no Google Cloud.
4. Depois vá em **Storage → Começar** (se ainda não estiver ativo) e, em **Regras**, cole o conteúdo de `storage.rules` e clique em **Publicar**. Se o Firebase pedir permissão para as regras consultarem o Firestore, clique em **Conceder**.

### 2. Subir os arquivos no GitHub
No repositório `mazetti-tilp-ideias-1`, clique em **Add file → Upload files** e arraste **todo o conteúdo desta pasta**:
- `index.html`, `app.js`, `styles.css`, `firebase-config.js`, `firestore.rules`, `storage.rules`, `LEIAME.md`
- a pasta **`js`** inteira (com a subpasta `modulos`)

Confirme com **Commit changes**. Em 1–2 minutos o site atualiza no mesmo endereço.
> Os arquivos com o mesmo nome são substituídos. Não precisa apagar nada antes.

### 3. Primeiro acesso
Entre normalmente. O tema padrão é **Escuro premium**, e cada um pode trocar em **Configurações**.

---

## Teste rápido de cada área (2 minutos cada)
1. **Clientes:** clique em *Novo cliente*, preencha nome e telefone e marque o status *Ativo*. Na ficha, adicione um produto *Mensal* de 30 €. A cobrança do mês aparece sozinha em *Cobranças e pagamentos*. Marque-a como paga: o *Total investido* sobe e a linha do tempo registra o pagamento. Depois teste o botão *WhatsApp* e anexe um PDF em *Contratos*.
2. **Reuniões:** clique numa cadeira livre e depois em *Entrar na chamada*. O Jitsi abre numa aba nova. Peça ao William para abrir a mesma tela: ele vê você sentado. Em seguida, agende uma reunião ligada ao cliente, clique no ícone de ata, escreva um resumo e salve no histórico do cliente.
3. **Faturamento:** lance uma *Despesa* (ex.: hospedagem 10 €). Use as setas para trocar de mês e confira os totais e o gráfico.
4. **Gestão:** crie a meta "10 clientes ativos" (como medir: *Clientes ativos*). A barra de progresso se atualiza sozinha.
5. **Estoque:** cadastre o seu notebook. Na ficha, registre uma movimentação trocando o responsável para o William.
6. **Configurações:** troque o tema e o modo claro/escuro.

## Bom saber
- **Cobranças automáticas:** cada assinatura mensal ou anual *ativa* gera a cobrança do mês quando alguém abre a plataforma, sem duplicar. Elas começam no mês em que o produto foi cadastrado. Se você apagar uma cobrança automática, ela não volta naquele mês.
- **Videochamada:** o Jitsi gratuito não pode mais ser embutido dentro da página (corta em 5 minutos), por isso ele abre numa aba nova. Se preferirem Zoom ou Google Meet, colem o link fixo em *Configurações* e marquem "Usar o link fixo".
- **Cadeiras:** se alguém fechar o navegador sem levantar, a cadeira se libera sozinha em cerca de 3 minutos.
- **Clientes não têm login:** a plataforma é só da equipe.

## Estrutura do código
```
index.html          telas e menu lateral
app.js              login, dados em tempo real, rotas e temas
styles.css          visual (5 temas × claro/escuro)
firebase-config.js  dados do projeto Firebase + e-mails dos sócios
js/firebase.js      conexão com o Firebase
js/core.js          utilidades, ícones, formulários, anexos, gráficos e cálculos
js/modulos/         uma área por arquivo: painel, ideias, tarefas, clientes,
                    reunioes, faturamento, gestao, estoque, equipe, config
```

## Banco de dados (Firestore)
- **Coleções da versão 1, sem mudanças:** `members` (agora com `theme` e `mode`), `invites`, `ideas` (com `comments` dentro), `tasks` (agora com `clientId` opcional)
- **Coleções novas:**
  - `clients` (com `history` e `files` dentro de cada cliente)
  - `products`
  - `transactions`
  - `meetings`
  - `rooms`
  - `goals`
  - `companyDocs`
  - `assets` (com `moves` dentro de cada item)
  - `settings`
