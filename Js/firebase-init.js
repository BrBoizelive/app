// ============================================================
//  FIREBASE CONFIG  — apna config yahan paste karo
//  Firebase Console > Project settings > Your apps > Web app > SDK config
//  (Yeh keys public hoti hain, asli security firestore.rules se aati hai)
// ============================================================
const firebaseConfig = {
  apiKey: "PASTE_API_KEY",
  authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_PROJECT_ID.appspot.com",
  messagingSenderId: "PASTE_SENDER_ID",
  appId: "PASTE_APP_ID"
};

const FIREBASE_READY = !String(firebaseConfig.apiKey).startsWith('PASTE');

let auth = null;
let db = null;

if (FIREBASE_READY) {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();
}
