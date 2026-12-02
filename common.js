// Shared helpers (player + admin)

function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function openModal(id) {
  document.getElementById(id).classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

function showSetupBanner() {
  const el = document.getElementById('setupBanner');
  if (el) el.classList.remove('hidden');
}

function friendlyError(e) {
  if (e && e.code === 'permission-denied') return 'Permission denied (Firestore rules check karo).';
  if (e && e.code === 'unavailable') return 'Network problem, dobara try karo.';
  return (e && e.message) || 'Something went wrong.';
}

// Split an array into chunks (Firestore batches max 500 writes)
function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
