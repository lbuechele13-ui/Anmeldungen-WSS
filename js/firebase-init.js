import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDyR0wR0MxQjMWWQhwB01lDNaYWP9Ubndc",
  authDomain: "anmeldung-wss-1.firebaseapp.com",
  projectId: "anmeldung-wss-1",
  storageBucket: "anmeldung-wss-1.firebasestorage.app",
  messagingSenderId: "339378177123",
  appId: "1:339378177123:web:b74ea28689c24199806456"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
