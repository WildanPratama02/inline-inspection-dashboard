import axios from 'axios';

// The dashboard server serves both PSI levels and keeps the M100 key on the server.
const PSI_API_BASE = (import.meta.env.VITE_PSI_API_BASE || '').replace(/\/+$/, ''); // kosong = same-origin (dev proxy / server static)

const LEVELS = {
  'PSI LV.1': 'lv1',
  'PSI LV.2': 'lv2',
};

// ── Fetch rows PSI dari API server (submissions + findings + photos) ──
export const fetchPsiRows = async (level = 'PSI LV.2') => {
  const levelParam = LEVELS[level] || 'lv2';
  const res = await axios.get(`${PSI_API_BASE}/api/psi/rows`, { params: { level: levelParam } });
  if (!res.data?.ok || !Array.isArray(res.data.rows)) throw new Error('Respons API PSI tidak valid.');
  const rows = res.data.rows;
  // Flag asal data agar UI/export tidak perlu menebak-nebak
  rows.forEach((r) => {
    r.source = 'M100DB';
    // Jika API ada di host lain, link foto relatif (/photos/...) harus menunjuk ke host API
    if (PSI_API_BASE) {
      Object.keys(r).forEach((k) => {
        if (/^link\d+$/.test(k) && typeof r[k] === 'string' && r[k].startsWith('/photos/')) r[k] = PSI_API_BASE + r[k];
      });
    }
  });
  return rows;
};

export const checkPsiApiHealth = async () => {
  const res = await axios.get(`${PSI_API_BASE}/api/psi/health`, { timeout: 5000 });
  return res.data;
};
