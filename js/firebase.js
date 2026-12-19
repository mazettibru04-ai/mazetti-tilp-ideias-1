// =============================================================
//  Conexão com o Firebase (mesmo projeto, mesmo login e mesmos dados da versão 1)
// =============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, orderBy, limit,
  onSnapshot, serverTimestamp, arrayUnion, arrayRemove, increment, getDocs, writeBatch,
  runTransaction, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { firebaseConfig, OWNER_EMAILS } from "../firebase-config.js";

export const configured = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("COLE");

let fbApp = null;
export let auth = null, db = null, storage = null;
if (configured) {
  fbApp = initializeApp(firebaseConfig);
  auth = getAuth(fbApp);
  db = getFirestore(fbApp);
  storage = getStorage(fbApp);
}

export {
  OWNER_EMAILS,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile,
  sendPasswordResetEmail, signOut,
  doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, orderBy, limit, onSnapshot,
  serverTimestamp, arrayUnion, arrayRemove, increment, getDocs, writeBatch, runTransaction, deleteField,
  ref, uploadBytesResumable, getDownloadURL, deleteObject
};
