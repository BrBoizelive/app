# Brboize Esports — setup (Firebase)

## URLs
- Players: `index.html`
- Admin (secret URL): `admin-ff1c4caf648905c5.html`  — kahin link mat karo, sirf apne paas rakho.

## Setup (5 min)
1. Firebase Console > naya project > **Add web app** > config copy karo.
2. `js/firebase-init.js` mein config paste karo.
3. **Authentication > Sign-in method**: enable **Anonymous** (players ke liye), **Email/Password** aur/ya **Google** (admin ke liye).
4. Authentication > Users > Add user: apni admin email + password (Google use karo to skip).
5. **Firestore Database** banao (production mode).
6. `firestore.rules` kholo, `YOUR_ADMIN_EMAIL@gmail.com` apni email se badlo, phir Firestore > Rules mein paste karke Publish.
7. Authentication > Settings > Authorized domains mein apna hosting domain add karo.
8. Firebase Hosting / Netlify / GitHub Pages par upload karo.

## Security
Secret URL sirf chhupane ke liye hai. Asli lock = Firebase login + `firestore.rules` (sirf rules mein likhi admin email hi admin hai).
Admin URL badalna ho to `admin-*.html` ka naam rename kar do.
