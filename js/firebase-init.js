// ============================================================
//  FIREBASE CONFIG  — apna config yahan paste karo
//  Firebase Console > Project settings > Your apps > Web app > SDK config
//  (Yeh keys public hoti hain, asli security firestore.rules se aati hai)
// ============================================================
const firebaseConfig = {
  apiKey: "AIzaSyDJiAxXw5-FvJ6krrPJAHCOKSXl_Sth5EE",
  authDomain: "brboizeesports.firebaseapp.com",
  projectId: "brboizeesports",
  storageBucket: "brboizeesports.firebasestorage.app",
  messagingSenderId: "913438312610",
  appId: "1:913438312610:web:30bed7b3a2873c87796ffb",
  measurementId: "G-CKY6DJNYGJ"
  };

const FIREBASE_READY = !String(firebaseConfig.apiKey).startsWith('PASTE');

let auth = null;
let db = null;

if (FIREBASE_READY) {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();
}
