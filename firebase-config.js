// =============================================================
//  CONFIGURAÇÃO DO FIREBASE — preencha com os dados do SEU projeto
//  (Firebase Console → Configurações do projeto → Seus apps → </>)
// =============================================================
export const firebaseConfig = {
  apiKey: "AIzaSyBB_yn8Kggok3Khw0CdQuINBAQ-PU389Xw",
  authDomain: "central-de-ideas.firebaseapp.com",
  projectId: "central-de-ideas",
  storageBucket: "central-de-ideas.firebasestorage.app",
  messagingSenderId: "369224128050",
  appId: "1:369224128050:web:f8c85504e6f7f463db4e2b"
};

// E-mails dos sócios. Quem criar conta com um destes e-mails vira
// ADMINISTRADOR automaticamente (pode convidar e remover pessoas).
// Coloque os MESMOS e-mails no arquivo firestore.rules.
export const OWNER_EMAILS = [
  "joaopaulomazettinegrao@hotmail.com",
  "wiliamtilp@gmail.com"
];
