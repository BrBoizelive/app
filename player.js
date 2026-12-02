// ============================================================
//  PLAYER SITE — no usernames, no admin code here.
//  Players sign in anonymously so Firestore rules can protect
//  their registration data and Room ID/Password.
// ============================================================

const view = { tournaments: [], slots: [], results: [], myRegs: [], rooms: {} };
const roomUnsubs = {};
let activeTourneyId = null;
let activeClaim = null; // { id, title }
let myUid = null;
let myRegsUnsub = null;

// ---------- small local convenience (prefill only) ----------
function loadSaved() {
  try { return JSON.parse(localStorage.getItem('ff_player') || '{}'); } catch { return {}; }
}
function savePrefill(data) {
  try { localStorage.setItem('ff_player', JSON.stringify({ ...loadSaved(), ...data })); } catch { /* ignore */ }
}

function showAppError(msg) {
  const el = document.getElementById('appError');
  el.textContent = msg;
  el.classList.remove('hidden');
}

// ---------- tabs ----------
function switchTab(tab, btn) {
  ['tournaments', 'myMatches', 'results'].forEach(t => {
    document.getElementById('tab-' + t).classList.add('hidden');
  });
  document.getElementById('tab-' + tab).classList.remove('hidden');
  document.querySelectorAll('.tabs .tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

// ---------- rendering ----------
function renderTournaments() {
  const container = document.getElementById('tournamentList');
  container.innerHTML = '';

  if (view.tournaments.length === 0) {
    container.innerHTML = '<p class="helper">Abhi koi tournament nahi hai.</p>';
    return;
  }

  view.tournaments.forEach(t => {
    const filled = view.slots.filter(s => s.tid === t.id).length;
    const isFull = filled >= t.totalSlots;
    const isLocked = !!t.locked;
    const status = String(t.status || 'UPCOMING');
    const statusClass = isLocked ? 'locked' : status.toLowerCase();
    const statusLabel = isLocked ? 'LOCKED' : status;

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-header">
          <div class="card-title">${esc(t.title)}</div>
          <span class="tag ${esc(statusClass)}">${esc(statusLabel)}</span>
        </div>
        <p class="helper" style="margin-bottom:14px;">${esc(t.mode)} • ${esc(new Date(t.time).toLocaleString())}</p>
        <div class="meta-grid">
          <div class="meta-item"><span>Prize Pool</span><strong>₹${esc(t.prize)}</strong></div>
          <div class="meta-item"><span>Entry Fee</span><strong>${t.fee === 0 ? 'FREE' : '₹' + esc(t.fee)}</strong></div>
          <div class="meta-item"><span>Slots Filled</span><strong>${filled} / ${esc(t.totalSlots)}</strong></div>
          <div class="meta-item"><span>Room Status</span><strong>${t.roomReleased ? 'RELEASED' : 'Before Match'}</strong></div>
        </div>
      </div>
      <button ${(isFull || isLocked) ? 'disabled' : ''} onclick="openRegisterModal('${esc(t.id)}')">
        ${isLocked ? 'Registration Locked' : (isFull ? 'Lobby Full' : 'Select Slot & Join')}
      </button>
    `;
    container.appendChild(card);
  });
}

function renderMyMatches() {
  const container = document.getElementById('myMatchesList');
  container.innerHTML = '';

  if (view.myRegs.length === 0) {
    container.innerHTML = '<p class="helper">Is device se abhi koi slot book nahi hua.</p>';
    return;
  }

  view.myRegs.forEach(r => {
    const t = view.tournaments.find(x => x.id === r.tid);
    if (!t) return;

    const room = view.rooms[r.tid];
    const canSeeRoom = r.status === 'VERIFIED' && room && room.roomId;
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-header">
          <div class="card-title">${esc(t.title)}</div>
          <span class="tag ${r.status === 'VERIFIED' ? 'live' : ''}">${esc(r.status)}</span>
        </div>
        <p class="helper" style="margin-bottom:12px;">Slot #${esc(r.slot)} • IGN: <strong>${esc(r.ign)}</strong> (UID: ${esc(r.uid)})</p>
        ${canSeeRoom ? `
          <div class="room-box">
            <div>ROOM ID: <code>${esc(room.roomId)}</code></div>
            <div style="margin-top:6px;">PASSWORD: <code>${esc(room.roomPass)}</code></div>
          </div>
        ` : `
          <p class="helper">${r.status !== 'VERIFIED'
            ? 'Payment verification pending. Room ID unlocks once verified.'
            : 'Verified! Room ID & Password yahan dikhega jab admin release karega.'}</p>
        `}
      </div>
    `;
    container.appendChild(card);
  });
}

function renderResults() {
  const container = document.getElementById('resultsList');
  container.innerHTML = '';
  const dayMs = 24 * 60 * 60 * 1000;
  const live = view.results.filter(r => (Date.now() - r.createdAt) < dayMs);

  if (live.length === 0) {
    container.innerHTML = '<p class="helper">No recent results in the last 24 hours.</p>';
    return;
  }

  live.forEach(res => {
    const hrsLeft = Math.max(1, Math.round(24 - (Date.now() - res.createdAt) / 3600000));
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-header">
          <div class="card-title">${esc(res.tourneyTitle)}</div>
          <span class="tag">${hrsLeft}h left</span>
        </div>
        <div style="margin-top:12px; font-size:13px; display:flex; flex-direction:column; gap:6px;">
          <div><strong>#1 Winner:</strong> ${esc(res.rank1)}</div>
          <div><strong>#2 Runner-Up:</strong> ${esc(res.rank2)}</div>
          <div><strong>MVP / Top Kills:</strong> ${esc(res.mvp)}</div>
        </div>
      </div>
      <button onclick="openClaimModal('${esc(res.id)}')">Claim Winner Prize</button>
    `;
    container.appendChild(card);
  });
}

function renderAll() {
  renderTournaments();
  renderMyMatches();
  renderResults();
}

// ---------- registration ----------
function openRegisterModal(tourneyId) {
  const t = view.tournaments.find(x => x.id === tourneyId);
  if (!t || t.locked) return;
  if (!myUid) { showAppError('Sign-in ho raha hai, ek second baad try karo.'); return; }

  activeTourneyId = tourneyId;
  const saved = loadSaved();

  document.getElementById('regModalTitle').textContent = `Join: ${t.title}`;
  document.getElementById('regSlotNum').value = '';
  document.getElementById('regIgn').value = saved.ign || '';
  document.getElementById('regUid').value = saved.uid || '';
  document.getElementById('regPhone').value = saved.phone || '';
  document.getElementById('regUtr').value = '';
  document.getElementById('regError').textContent = '';

  const paySec = document.getElementById('paymentSection');
  if (t.fee === 0) {
    paySec.classList.add('hidden');
  } else {
    paySec.classList.remove('hidden');
    document.getElementById('regFeeNote').textContent =
      `Entry Fee: ₹${t.fee}. UPI se bhejo aur 12-digit UTR number paste karo.`;
  }

  const matrix = document.getElementById('modalSlotMatrix');
  matrix.innerHTML = '';
  const taken = new Map(view.slots.filter(s => s.tid === tourneyId).map(s => [s.slot, s.status]));
  for (let i = 1; i <= t.totalSlots; i++) {
    const status = taken.get(i);
    const box = document.createElement('div');
    box.className = 'slot-box' + (status ? (status === 'VERIFIED' ? ' taken' : ' pending') : '');
    box.textContent = status ? `#${i} ${status === 'VERIFIED' ? 'BOOKED' : 'HOLD'}` : `SLOT #${i}`;
    if (!status) {
      box.onclick = () => { document.getElementById('regSlotNum').value = i; };
    }
    matrix.appendChild(box);
  }

  openModal('registerModal');
}

async function submitRegistration() {
  const t = view.tournaments.find(x => x.id === activeTourneyId);
  const errEl = document.getElementById('regError');
  errEl.textContent = '';
  if (!t || t.locked) return;

  const slot = parseInt(document.getElementById('regSlotNum').value, 10);
  const ign = document.getElementById('regIgn').value.trim();
  const uid = document.getElementById('regUid').value.trim();
  const phone = document.getElementById('regPhone').value.trim();
  const free = t.fee === 0;
  const utr = free ? 'FREE_ENTRY' : document.getElementById('regUtr').value.trim();

  if (!slot) return void (errEl.textContent = 'Pehle ek slot select karo.');
  if (!ign) return void (errEl.textContent = 'IGN daalo.');
  if (!/^\d{5,15}$/.test(uid)) return void (errEl.textContent = 'Free Fire UID sirf digits (5–15) hona chahiye.');
  if (!/^\d{10}$/.test(phone)) return void (errEl.textContent = '10-digit mobile number daalo.');
  if (!free && !/^\d{12}$/.test(utr)) return void (errEl.textContent = 'UTR exactly 12 digits ka hona chahiye.');

  const key = `${t.id}_${slot}`;
  const status = free ? 'VERIFIED' : 'PENDING';
  const btn = document.getElementById('regSubmitBtn');
  btn.disabled = true;

  try {
    const batch = db.batch();
    batch.set(db.doc('slots/' + key), { tid: t.id, slot, status });
    batch.set(db.doc('registrations/' + key), {
      tid: t.id, slot, owner: myUid, ign, uid, phone, utr, status,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (free) {
      batch.set(db.doc('members/' + t.id + '_' + myUid), { tid: t.id, slot, uid: myUid });
    }
    await batch.commit();

    savePrefill({ ign, uid, phone });
    closeModal('registerModal');
    alert(free
      ? `Slot #${slot} confirmed! "My Slots & Room ID" tab dekho.`
      : `Slot #${slot} reserved! Admin aapka UTR (${utr}) verify karega.`);
  } catch (e) {
    errEl.textContent = e.code === 'permission-denied'
      ? 'Yeh slot abhi kisi aur ne le liya ya registration band hai. Dusra slot chuno.'
      : friendlyError(e);
  } finally {
    btn.disabled = false;
  }
}

// ---------- prize claim ----------
function openClaimModal(resultId) {
  const res = view.results.find(r => r.id === resultId);
  if (!res) return;
  if (!myUid) { showAppError('Sign-in ho raha hai, ek second baad try karo.'); return; }
  activeClaim = { id: res.tourneyId || '', title: res.tourneyTitle };
  const saved = loadSaved();
  document.getElementById('claimIgn').value = saved.ign || '';
  document.getElementById('claimUid').value = saved.uid || '';
  document.getElementById('claimUpi').value = '';
  document.getElementById('claimError').textContent = '';
  openModal('claimModal');
}

async function submitPrizeClaim() {
  const errEl = document.getElementById('claimError');
  errEl.textContent = '';
  const ign = document.getElementById('claimIgn').value.trim();
  const uid = document.getElementById('claimUid').value.trim();
  const upi = document.getElementById('claimUpi').value.trim();

  if (!ign || !/^\d{5,15}$/.test(uid)) return void (errEl.textContent = 'Valid IGN aur numeric UID daalo.');
  if (!/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(upi)) return void (errEl.textContent = 'Valid UPI ID daalo (e.g. name@okaxis).');
  if (!activeClaim) return;

  const btn = document.getElementById('claimSubmitBtn');
  btn.disabled = true;
  try {
    await db.collection('claims').add({
      owner: myUid,
      tourneyId: activeClaim.id,
      tourneyTitle: activeClaim.title,
      ign, uid, upi,
      status: 'PENDING',
      createdAt: Date.now()
    });
    savePrefill({ ign, uid });
    closeModal('claimModal');
    alert('Prize claim submit ho gaya! Admin UPI payout process karega.');
  } catch (e) {
    errEl.textContent = friendlyError(e);
  } finally {
    btn.disabled = false;
  }
}

// ---------- realtime data ----------
function watchRooms() {
  const wanted = new Set(view.myRegs.filter(r => r.status === 'VERIFIED').map(r => r.tid));
  wanted.forEach(tid => {
    if (roomUnsubs[tid]) return;
    roomUnsubs[tid] = db.doc('rooms/' + tid).onSnapshot(snap => {
      view.rooms[tid] = snap.exists ? snap.data() : null;
      renderMyMatches();
    }, () => {
      // not (yet) allowed to read — retry on next registrations update
      if (roomUnsubs[tid]) { roomUnsubs[tid](); delete roomUnsubs[tid]; }
      view.rooms[tid] = null;
    });
  });
}

function watchMyRegs() {
  if (myRegsUnsub) myRegsUnsub();
  myRegsUnsub = db.collection('registrations').where('owner', '==', myUid).onSnapshot(snap => {
    view.myRegs = snap.docs.map(d => d.data()).sort((a, b) => a.slot - b.slot);
    watchRooms();
    renderMyMatches();
  }, e => showAppError(friendlyError(e)));
}

function startPublicWatchers() {
  db.collection('tournaments').orderBy('createdAt', 'desc').onSnapshot(snap => {
    view.tournaments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll();
  }, e => showAppError(friendlyError(e)));

  db.collection('slots').onSnapshot(snap => {
    view.slots = snap.docs.map(d => d.data());
    renderTournaments();
  }, e => showAppError(friendlyError(e)));

  db.collection('results').orderBy('createdAt', 'desc').onSnapshot(snap => {
    view.results = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderResults();
  }, e => showAppError(friendlyError(e)));

  setInterval(renderResults, 60 * 1000);
}

function startApp() {
  startPublicWatchers();
  auth.onAuthStateChanged(user => {
    if (!user) {
      auth.signInAnonymously().catch(e => showAppError('Sign-in fail: ' + friendlyError(e)));
      return;
    }
    if (myUid === user.uid) return;
    myUid = user.uid;
    watchMyRegs();
  });
}

if (!FIREBASE_READY) {
  showSetupBanner();
} else {
  startApp();
}
