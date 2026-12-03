import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDK-F-FY2DSQJ-RE1vSZBXcJ4F0mIq_pqw",
  authDomain: "otaku-no-bafo.firebaseapp.com",
  projectId: "otaku-no-bafo",
  storageBucket: "otaku-no-bafo.firebasestorage.app",
  messagingSenderId: "479401804584",
  appId: "1:479401804584:web:23680f33f640a32f13c61d"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);