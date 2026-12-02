// ============================================================
//  ADMIN CONSOLE — Firebase Auth login. Real protection = firestore.rules
//  (client checks below are only for UX; rules enforce admin-only writes).
// ============================================================

const STANDARD_PLACEMENT_PTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];

const S = { tournaments: [], regs: [], claims: [], results: [], pts: null };
let unsubs = [];
let activeTourneyId = null;
let pendingLoginMsg = '';

function defaultPts() {
  return { killPoint: 1, placementPoints: [...STANDARD_PLACEMENT_PTS], calcTeams: [] };
}

// ---------- auth ----------
function showLogin(msg) {
  document.getElementById('loginView').classList.remove('hidden');
  document.getElementById('adminView').classList.add('hidden');
  document.getElementById('adminHeaderTools').classList.add('hidden');
  document.getElementById('loginError').textContent = msg || pendingLoginMsg || '';
  pendingLoginMsg = '';
}

function showConsole(user) {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('adminView').classList.remove('hidden');
  document.getElementById('adminHeaderTools').classList.remove('hidden');
  document.getElementById('adminEmailLabel').textContent = user.email || '';
}

function unsubscribeAll() {
  unsubs.forEach(u => u());
  unsubs = [];
}

async function loginWithEmail() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass = document.getElementById('loginPassword').value;
  const errEl = document.getElementById('loginError');
  const btn = document.getElementById('loginBtn');
  errEl.textContent = '';
  if (!email || !pass) { errEl.textContent = 'Email aur password daalo.'; return; }

  btn.disabled = true;
  try {
    await auth.signInWithEmailAndPassword(email, pass);
  } catch (e) {
    errEl.textContent = 'Login fail. Email/password check karo.';
  } finally {
    btn.disabled = false;
  }
}

async function loginWithGoogle() {
  document.getElementById('loginError').textContent = '';
  try {
    await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user') {
      document.getElementById('loginError').textContent = 'Google login fail: ' + (e.message || e.code);
    }
  }
}

function logoutAdmin() {
  auth.signOut();
}

async function onAuth(user) {
  unsubscribeAll();
  if (!user || user.isAnonymous) {
    showLogin();
    return;
  }

  // Rules decide who is admin: a non-admin account cannot read config/points.
  try {
    await db.doc('config/points').get();
  } catch (e) {
    pendingLoginMsg = e.code === 'permission-denied'
      ? 'Yeh account admin nahi hai.'
      : 'Check fail: ' + friendlyError(e);
    await auth.signOut();
    return;
  }

  showConsole(user);
  subscribe();
}

// ---------- realtime data ----------
function onErr(e) {
  console.error(e);
  alert(friendlyError(e));
}

function subscribe() {
  unsubs = [
    db.collection('tournaments').orderBy('createdAt', 'desc').onSnapshot(s => {
      S.tournaments = s.docs.map(d => ({ id: d.id, ...d.data() }));
      renderAdmin();
    }, onErr),
    db.collection('registrations').onSnapshot(s => {
      S.regs = s.docs.map(d => ({ id: d.id, ...d.data() }));
      renderAdmin();
    }, onErr),
    db.collection('claims').onSnapshot(s => {
      S.claims = s.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      renderAdmin();
    }, onErr),
    db.collection('results').onSnapshot(s => {
      S.results = s.docs.map(d => ({ id: d.id, ...d.data() }));
      const dayMs = 24 * 60 * 60 * 1000;
      s.docs.filter(d => Date.now() - d.data().createdAt >= dayMs)
        .forEach(d => d.ref.delete().catch(() => {}));
    }, onErr),
    db.doc('config/points').onSnapshot(s => {
      S.pts = s.exists ? { ...defaultPts(), ...s.data() } : defaultPts();
      renderPointsCalculator();
    }, onErr)
  ];
}

// ---------- tabs / modals ----------
function switchAdminTab(tab, btn) {
  ['manageTourneys', 'verifyPayments', 'pointsCalc', 'postResults', 'prizeClaims'].forEach(t => {
    document.getElementById('admin-' + t).classList.add('hidden');
  });
  document.getElementById('admin-' + tab).classList.remove('hidden');
  document.querySelectorAll('#adminView .tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

// ---------- tournaments ----------
function openCreateModal() {
  openModal('createModal');
}

async function createTournament() {
  const title = document.getElementById('newTitle').value.trim();
  const mode = document.getElementById('newMode').value;
  const totalSlots = parseInt(document.getElementById('newSlots').value, 10);
  const fee = parseInt(document.getElementById('newFee').value, 10);
  const prize = parseInt(document.getElementById('newPrize').value, 10);
  const time = document.getElementById('newTime').value || new Date().toISOString().slice(0, 16);

  if (!title) return void alert('Enter a tournament title.');
  if (!(totalSlots >= 2 && totalSlots <= 48)) return void alert('Total slots 2 se 48 ke beech hona chahiye.');
  if (!(fee >= 0) || !(prize >= 0)) return void alert('Fee aur prize 0 ya usse zyada hone chahiye.');

  try {
    await db.collection('tournaments').add({
      title, mode, totalSlots, fee, prize, time,
      status: 'UPCOMING',
      locked: false,
      roomReleased: false,
      createdAt: Date.now()
    });
    closeModal('createModal');
  } catch (e) { onErr(e); }
}

async function toggleTournamentLock(tid) {
  const t = S.tournaments.find(x => x.id === tid);
  if (!t) return;
  try { await db.doc('tournaments/' + tid).update({ locked: !t.locked }); } catch (e) { onErr(e); }
}

function openRoomModal(tid) {
  activeTourneyId = tid;
  document.getElementById('editRoomId').value = '';
  document.getElementById('editRoomPass').value = '';
  db.doc('rooms/' + tid).get().then(s => {
    if (s.exists) {
      document.getElementById('editRoomId').value = s.data().roomId || '';
      document.getElementById('editRoomPass').value = s.data().roomPass || '';
    }
  }).catch(() => {});
  openModal('roomModal');
}

async function saveRoomDetails() {
  const t = S.tournaments.find(x => x.id === activeTourneyId);
  if (!t) return;
  const roomId = document.getElementById('editRoomId').value.trim();
  const roomPass = document.getElementById('editRoomPass').value.trim();

  try {
    const batch = db.batch();
    batch.set(db.doc('rooms/' + t.id), { roomId, roomPass });
    const patch = { roomReleased: !!roomId };
    if (roomId && t.status === 'UPCOMING') patch.status = 'LIVE';
    batch.update(db.doc('tournaments/' + t.id), patch);
    await batch.commit();
    closeModal('roomModal');
  } catch (e) { onErr(e); }
}

async function deleteDocs(refs) {
  for (const part of chunk(refs, 400)) {
    const batch = db.batch();
    part.forEach(r => batch.delete(r));
    await batch.commit();
  }
}

async function deleteTournament(tid) {
  if (!confirm('Is tournament ko aur uski saari registrations ko delete karna hai?')) return;
  try {
    const [regs, slots, members] = await Promise.all([
      db.collection('registrations').where('tid', '==', tid).get(),
      db.collection('slots').where('tid', '==', tid).get(),
      db.collection('members').where('tid', '==', tid).get()
    ]);
    const refs = [
      ...regs.docs.map(d => d.ref),
      ...slots.docs.map(d => d.ref),
      ...members.docs.map(d => d.ref),
      db.doc('rooms/' + tid),
      db.doc('tournaments/' + tid)
    ];
    await deleteDocs(refs);
  } catch (e) { onErr(e); }
}

// ---------- registrations ----------
async function verifyRegistration(regId, approve) {
  const r = S.regs.find(x => x.id === regId);
  if (!r) return;
  try {
    const batch = db.batch();
    if (approve) {
      batch.update(db.doc('registrations/' + regId), { status: 'VERIFIED' });
      batch.update(db.doc('slots/' + regId), { status: 'VERIFIED' });
      batch.set(db.doc('members/' + r.tid + '_' + r.owner), { tid: r.tid, slot: r.slot, uid: r.owner });
    } else {
      if (!confirm('Is registration ko remove karna hai? Slot free ho jayega.')) return;
      batch.delete(db.doc('registrations/' + regId));
      batch.delete(db.doc('slots/' + regId));
      // keep room access only if this owner has no other verified slot in that tournament
      const other = S.regs.some(x => x.id !== regId && x.tid === r.tid && x.owner === r.owner && x.status === 'VERIFIED');
      if (!other) batch.delete(db.doc('members/' + r.tid + '_' + r.owner));
    }
    await batch.commit();
  } catch (e) { onErr(e); }
}

// ---------- results ----------
async function publishResult() {
  const tid = document.getElementById('resultTourneySelect').value;
  const t = S.tournaments.find(x => x.id === tid);
  const rank1 = document.getElementById('resRank1').value.trim();
  const rank2 = document.getElementById('resRank2').value.trim();
  const mvp = document.getElementById('resMvp').value.trim();

  if (!t || !rank1) return void alert('Select a tournament and enter #1 Winner.');

  try {
    const batch = db.batch();
    batch.set(db.collection('results').doc(), {
      tourneyId: t.id,
      tourneyTitle: t.title,
      rank1,
      rank2: rank2 || 'N/A',
      mvp: mvp || 'N/A',
      createdAt: Date.now()
    });
    batch.update(db.doc('tournaments/' + t.id), { status: 'COMPLETED' });
    await batch.commit();
    ['resRank1', 'resRank2', 'resMvp'].forEach(id => { document.getElementById(id).value = ''; });
    alert('Result published! Visible for 24 hours.');
  } catch (e) { onErr(e); }
}

async function markClaimPaid(claimId) {
  try { await db.doc('claims/' + claimId).update({ status: 'PAID' }); } catch (e) { onErr(e); }
}

async function exportBackupJSON() {
  try {
    const out = {};
    for (const c of ['tournaments', 'slots', 'registrations', 'rooms', 'results', 'claims', 'config']) {
      const snap = await db.collection(c).get();
      out[c] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brboize-esports-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) { onErr(e); }
}

// ---------- points calculator ----------
async function savePts() {
  try { await db.doc('config/points').set(S.pts); } catch (e) { onErr(e); }
}

function getPlacementPoints(rank) {
  const r = Math.max(1, parseInt(rank, 10) || 12);
  const arr = S.pts.placementPoints;
  return r <= arr.length ? (parseInt(arr[r - 1], 10) || 0) : 0;
}

function getComputedStandings() {
  const killPt = parseFloat(S.pts.killPoint) || 0;
  return S.pts.calcTeams
    .map(item => {
      const placePts = getPlacementPoints(item.placement);
      const kills = Math.max(0, parseInt(item.kills, 10) || 0);
      const killPts = kills * killPt;
      return { ...item, kills, placePts, killPts, totalPts: placePts + killPts };
    })
    .sort((a, b) => {
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      if (a.placement !== b.placement) return a.placement - b.placement;
      return b.kills - a.kills;
    });
}

function renderPointsCalculator() {
  if (!S.pts) return;

  fillSelect('calcTourneySelect');

  const rulesGrid = document.getElementById('pointsRulesGrid');
  rulesGrid.innerHTML = `
    <div class="form-group" style="margin:0;">
      <label>Kill Pts / Kill</label>
      <input type="number" step="0.5" min="0" value="${esc(S.pts.killPoint)}"
        onchange="updateKillPoint(this.value)" />
    </div>
  ` + S.pts.placementPoints.map((pts, idx) => `
    <div class="form-group" style="margin:0;">
      <label>#${idx + 1} Place Pts</label>
      <input type="number" min="0" value="${esc(pts)}"
        onchange="updatePlacementPoint(${idx}, this.value)" />
    </div>
  `).join('');

  const tbody = document.getElementById('calcTeamsBody');
  tbody.innerHTML = '';
  getComputedStandings().forEach((row, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>#${idx + 1}</strong></td>
      <td><input type="text" value="${esc(row.team)}" placeholder="Team / IGN"
          onchange="updateCalcTeam('${esc(row.id)}', 'team', this.value)" /></td>
      <td><input type="number" min="1" max="48" value="${esc(row.placement)}" style="width:76px;"
          onchange="updateCalcTeam('${esc(row.id)}', 'placement', this.value)" /></td>
      <td><input type="number" min="0" max="99" value="${esc(row.kills)}" style="width:76px;"
          onchange="updateCalcTeam('${esc(row.id)}', 'kills', this.value)" /></td>
      <td>${row.placePts}</td>
      <td>${row.killPts}</td>
      <td><span class="pts-total">${row.totalPts}</span></td>
      <td><button class="danger" style="padding:5px 10px;" onclick="removeCalcTeam('${esc(row.id)}')">X</button></td>
    `;
    tbody.appendChild(tr);
  });
}

function updateKillPoint(val) {
  S.pts.killPoint = parseFloat(val) || 0;
  renderPointsCalculator();
  savePts();
}

function updatePlacementPoint(idx, val) {
  S.pts.placementPoints[idx] = parseInt(val, 10) || 0;
  renderPointsCalculator();
  savePts();
}

function resetDefaultPointsConfig() {
  S.pts.killPoint = 1;
  S.pts.placementPoints = [...STANDARD_PLACEMENT_PTS];
  renderPointsCalculator();
  savePts();
}

function newCalcId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function addCalcTeamRow() {
  S.pts.calcTeams.push({ id: newCalcId(), team: 'New Squad', placement: 12, kills: 0 });
  renderPointsCalculator();
  savePts();
}

function updateCalcTeam(id, field, val) {
  const item = S.pts.calcTeams.find(x => x.id === id);
  if (!item) return;
  if (field === 'team') item.team = val.trim().slice(0, 60);
  if (field === 'placement') item.placement = Math.max(1, parseInt(val, 10) || 1);
  if (field === 'kills') item.kills = Math.max(0, parseInt(val, 10) || 0);
  renderPointsCalculator();
  savePts();
}

function removeCalcTeam(id) {
  S.pts.calcTeams = S.pts.calcTeams.filter(x => x.id !== id);
  renderPointsCalculator();
  savePts();
}

function clearCalcRows() {
  if (!confirm('Calculator se saari teams hata dein?')) return;
  S.pts.calcTeams = [];
  renderPointsCalculator();
  savePts();
}

function loadVerifiedTeamsIntoCalc() {
  const tid = document.getElementById('calcTourneySelect').value;
  const verified = S.regs.filter(r => r.tid === tid && r.status === 'VERIFIED').sort((a, b) => a.slot - b.slot);
  if (verified.length === 0) return void alert('Selected tournament mein koi verified registration nahi hai.');
  S.pts.calcTeams = verified.map((r, idx) => ({
    id: newCalcId(),
    team: r.ign,
    placement: Math.min(12, idx + 1),
    kills: 0
  }));
  renderPointsCalculator();
  savePts();
}

async function publishStandingsToResults() {
  const tid = document.getElementById('calcTourneySelect').value;
  const t = S.tournaments.find(x => x.id === tid);
  const standings = getComputedStandings();
  if (!t || standings.length === 0) return void alert('Publish karne ke liye kam se kam ek team add karo.');

  const top1 = standings[0];
  const top2 = standings[1];
  const mvpTeam = [...standings].sort((a, b) => b.kills - a.kills)[0];

  try {
    const batch = db.batch();
    batch.set(db.collection('results').doc(), {
      tourneyId: t.id,
      tourneyTitle: t.title,
      rank1: `${top1.team} (${top1.totalPts} Pts • #${top1.placement} • ${top1.kills} Kills)`,
      rank2: top2 ? `${top2.team} (${top2.totalPts} Pts • #${top2.placement} • ${top2.kills} Kills)` : 'N/A',
      mvp: `${mvpTeam.team} — ${mvpTeam.kills} Kills`,
      createdAt: Date.now()
    });
    batch.update(db.doc('tournaments/' + t.id), { status: 'COMPLETED' });
    await batch.commit();
    alert('Standings published to the 24h Results tab!');
  } catch (e) { onErr(e); }
}

// ---------- rendering ----------
function fillSelect(id) {
  const sel = document.getElementById(id);
  const prev = sel.value;
  sel.innerHTML = S.tournaments.map(t => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('');
  if (prev && S.tournaments.some(t => t.id === prev)) sel.value = prev;
}

function renderAdmin() {
  fillSelect('resultTourneySelect');
  fillSelect('calcTourneySelect');

  const adminList = document.getElementById('adminTournamentList');
  adminList.innerHTML = '';
  S.tournaments.forEach(t => {
    const count = S.regs.filter(r => r.tid === t.id).length;
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-header">
          <div class="card-title">${esc(t.title)}</div>
          <span class="tag ${t.locked ? 'locked' : ''}">${t.locked ? 'LOCKED' : esc(t.status)}</span>
        </div>
        <p class="helper">${esc(t.mode)} • Slots: ${count}/${esc(t.totalSlots)} • Fee ₹${esc(t.fee)}</p>
        <p style="font-size:12px; margin-top:8px;">Room: <strong>${t.roomReleased ? 'Released' : 'Not Set'}</strong></p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button onclick="openRoomModal('${esc(t.id)}')">Set Room ID</button>
        <button class="secondary" onclick="toggleTournamentLock('${esc(t.id)}')">${t.locked ? 'Unlock' : 'Lock'}</button>
        <button class="danger" onclick="deleteTournament('${esc(t.id)}')">Delete</button>
      </div>
    `;
    adminList.appendChild(card);
  });

  // duplicate UTR detection
  const utrCount = {};
  S.regs.forEach(r => { if (r.utr && r.utr !== 'FREE_ENTRY') utrCount[r.utr] = (utrCount[r.utr] || 0) + 1; });

  const regBody = document.getElementById('adminRegistrationsTable');
  regBody.innerHTML = '';
  [...S.regs]
    .sort((a, b) => (a.tid === b.tid ? a.slot - b.slot : String(a.tid).localeCompare(b.tid)))
    .forEach(r => {
      const t = S.tournaments.find(x => x.id === r.tid);
      const dup = utrCount[r.utr] > 1;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${t ? esc(t.title) : 'Deleted'}</td>
        <td>#${esc(r.slot)}</td>
        <td>${esc(r.ign)}</td>
        <td>${esc(r.uid)}</td>
        <td>${esc(r.phone)}</td>
        <td><code>${esc(r.utr)}</code>${dup ? ' <span class="tag locked">DUPLICATE</span>' : ''}</td>
        <td><strong>${esc(r.status)}</strong></td>
        <td>
          ${r.status === 'PENDING'
            ? `<button class="success" style="padding:5px 10px;" onclick="verifyRegistration('${esc(r.id)}', true)">Approve</button>`
            : ''}
          <button class="danger" style="padding:5px 10px;" onclick="verifyRegistration('${esc(r.id)}', false)">Remove</button>
        </td>
      `;
      regBody.appendChild(tr);
    });

  const claimsBody = document.getElementById('adminClaimsTable');
  claimsBody.innerHTML = '';
  S.claims.forEach(c => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${esc(c.tourneyTitle)}</td>
      <td>${esc(c.ign)}</td>
      <td>${esc(c.uid)}</td>
      <td><code>${esc(c.upi)}</code></td>
      <td><strong>${esc(c.status)}</strong></td>
      <td>
        ${c.status === 'PENDING'
          ? `<button class="success" style="padding:5px 10px;" onclick="markClaimPaid('${esc(c.id)}')">Mark Paid</button>`
          : 'Completed'}
      </td>
    `;
    claimsBody.appendChild(tr);
  });
}

// ---------- boot ----------
if (!FIREBASE_READY) {
  showSetupBanner();
} else {
  auth.onAuthStateChanged(onAuth);
}
