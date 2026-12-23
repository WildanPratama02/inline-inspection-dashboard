export const normalizeKey = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const T1QM_TYPES = new Set(['T1QM1', 'T1QM2', 'T1QM3']);

export const normalizeT1qmType = (value) => {
  const normalized = String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  return T1QM_TYPES.has(normalized) ? `T1QM ${normalized.slice(-1)}` : '';
};

export const isT1qmType = (value) => Boolean(normalizeT1qmType(value));

export const getT1qmInspectionTypes = (rows = []) => [...new Set(rows
  .map((row) => {
    const typeKey = findKey(row, 'type_inspection', 'type inspection');
    return typeKey ? normalizeT1qmType(row[typeKey]) : '';
  })
  .filter(Boolean))].sort();

export const matchesT1qmInspectionType = (type, selectedTypes = []) => (
  selectedTypes.length === 0 || selectedTypes.includes(normalizeT1qmType(type))
);

export const normalizeDefectName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toUpperCase();

export const isT1qmDateAnomaly = (value) => {
  const date = String(value || '').trim();
  if (date === '2008-08-28') return true;

  const match = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return Boolean(match && Number(match[1]) === 28 && Number(match[2]) === 8 && Number(match[3]) === 2008);
};

export const findKey = (item, ...searchTerms) => {
  if (!item) return null;

  const entries = Object.keys(item).map((key) => ({
    key,
    normalized: normalizeKey(key)
  }));

  // 1. Exact match first across search terms
  for (const term of searchTerms) {
    const normalizedTerm = normalizeKey(term);
    const match = entries.find((entry) => entry.normalized === normalizedTerm);
    if (match) return match.key;
  }

  // 2. Starts with / prefix match
  for (const term of searchTerms) {
    const normalizedTerm = normalizeKey(term);
    const match = entries.find((entry) => entry.normalized.startsWith(normalizedTerm));
    if (match) return match.key;
  }

  // 3. Substring includes match
  for (const term of searchTerms) {
    const normalizedTerm = normalizeKey(term);
    const match = entries.find((entry) => entry.normalized.includes(normalizedTerm));
    if (match) return match.key;
  }

  return null;
};

// Gabungkan semua key unik dari kumpulan baris menjadi satu objek probe.
// Diperlukan karena key slot (defect_name_1..25, link1..75, dst.) tidak ada di
// semua baris — baris dari DB m100 hanya punya key slot sebanyak findings-nya,
// sehingga resolve key dari baris pertama saja (firstItem) membuat slot 2+ tidak
// terbaca. Sheet Google memiliki semua kolom di setiap baris jadi tidak terdampak.
export const buildKeyProbe = (...rowSets) => {
  const probe = {};
  rowSets.forEach((rows) => {
    (rows || []).forEach((row) => {
      if (row && typeof row === 'object') {
        Object.keys(row).forEach((k) => { probe[k] = ''; });
      }
    });
  });
  return probe;
};

export const getT1qmStatusCounts = (rows = []) => {
  const counts = { pass: 0, fail: 0, unknown: 0 };

  rows.forEach((row) => {
    const statusKey = findKey(row, 'status_po', 'status inspection', 'status');
    const status = String((statusKey && row[statusKey]) || '').trim().toUpperCase();

    if (status.includes('FAIL') || status.includes('REJECT') || status === 'F') counts.fail++;
    else if (status.includes('PASS') || status.includes('APPROV') || status === 'P') counts.pass++;
    else counts.unknown++;
  });

  return counts;
};

export const parseNumber = (value) => {
  if (value === null || value === undefined) return 0;

  const source = String(value).trim();
  if (/[a-z]/i.test(source)) return 0;

  const normalized = source
    .replace(/\./g, '')
    .replace(/,/g, '.')
    .replace(/[^\d.-]/g, '');

  if (!normalized) return 0;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const parsePercent = (value) => {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!str || str === '-' || str === 'NO DATA') return null;

  const cleaned = str.replace(/,/g, '.').replace(/[^\d.-]/g, '');
  if (!cleaned) return null;

  let parsed = parseFloat(cleaned);
  if (!Number.isFinite(parsed)) return null;

  if (parsed > 0 && parsed <= 1 && !str.includes('%')) {
    parsed = parsed * 100;
  }

  return parsed;
};

export const toLocalISODate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const makeLocalDate = (year, month, day) => {
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;
  return date;
};

// Parse sheet / m100 date values ("DD/MM/YYYY" or "YYYY-MM-DD") as local dates.
// Avoids `new Date('YYYY-MM-DD')` which parses as UTC and can shift the day.
export const parseLocalDate = (value) => {
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return makeLocalDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  const str = String(value ?? '').trim();
  if (!str || str === 'ALL' || str === '-') return null;

  let match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/);
  if (match) return makeLocalDate(Number(match[3]), Number(match[2]), Number(match[1]));

  match = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/);
  if (match) return makeLocalDate(Number(match[1]), Number(match[2]), Number(match[3]));

  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) return null;
  return makeLocalDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
};

export const toDateKey = (value) => {
  const date = parseLocalDate(value);
  return date ? toLocalISODate(date) : '';
};

// Date range filter using normalized YYYY-MM-DD keys (inclusive). startDate/endDate
// use the same format as DateRangePicker ('ALL' = unbounded).
export const isDateInRange = (value, startDate = 'ALL', endDate = 'ALL') => {
  const hasStart = Boolean(startDate && startDate !== 'ALL');
  const hasEnd = Boolean(endDate && endDate !== 'ALL');
  if (!hasStart && !hasEnd) return true;

  const rowKey = toDateKey(value);
  if (!rowKey) return false;
  if (hasStart) {
    const startKey = toDateKey(startDate) || String(startDate);
    if (rowKey < startKey) return false;
  }
  if (hasEnd) {
    const endKey = toDateKey(endDate) || String(endDate);
    if (rowKey > endKey) return false;
  }
  return true;
};

// Resolve the inspection date column of a row. Besides named columns
// (date / tanggal / tgl), the AQL & T1QM spreadsheet exports store the date in
// an unnamed column (blank header → key ""), so detect that by its date value.
export const findDateKey = (item) => {
  if (!item || typeof item !== 'object') return null;
  const named = findKey(item, 'date', 'tanggal', 'tgl');
  if (named) return named;
  const unnamed = Object.keys(item).find(
    (key) => !String(key).trim() && parseLocalDate(item[key]) !== null
  );
  return unnamed ?? null;
};

export const getISODates = (rows = []) => {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  let commonKey = null;
  for (const row of rows) {
    const key = findDateKey(row);
    if (key !== null) { commonKey = key; break; }
  }
  if (commonKey === null) return [];

  const dates = [];
  rows.forEach((row) => {
    if (!row || typeof row !== 'object') return;
    const key = Object.prototype.hasOwnProperty.call(row, commonKey)
      ? commonKey
      : findDateKey(row);
    if (key === null) return;
    const iso = toDateKey(row[key]);
    if (iso) dates.push(iso);
  });
  return dates;
};

// Default date filter: today if the rows contain today's date, else the latest date.
export const pickLatestISODate = (rows = [], today = toLocalISODate(new Date())) => {
  const uniqueDates = [...new Set(getISODates(rows))].sort();
  if (uniqueDates.length === 0) return 'ALL';
  return uniqueDates.includes(today) ? today : uniqueDates[uniqueDates.length - 1];
};

export const formatDateStr = (dateStr) => {
  if (!dateStr || dateStr === 'ALL') return '';
  const parts = String(dateStr).split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  if (parts.length === 3) {
    const [y, m, d] = parts;
    return `${parseInt(d)} ${months[parseInt(m) - 1]} ${y}`;
  }
  return dateStr;
};

export const getWeekStart = (dateStr) => {
  if (!dateStr) return '';

  let d;
  if (String(dateStr).includes('/')) {
    const [day, month, year] = String(dateStr).split('/').map(Number);
    d = new Date(year, month - 1, day);
  } else {
    d = new Date(dateStr);
  }

  if (isNaN(d.getTime())) return '';
  const day = d.getDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day; // shift to Monday
  const monday = new Date(d);
  monday.setDate(d.getDate() + diff);
  return toLocalISODate(monday);
};

export const getWeekLabel = (weekStartStr) => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let start;
  if (String(weekStartStr).includes('/')) {
    const [day, month, year] = String(weekStartStr).split('/').map(Number);
    start = new Date(year, month - 1, day);
  } else {
    start = new Date(weekStartStr);
  }

  if (isNaN(start.getTime())) return weekStartStr;

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return `${start.getDate()} ${months[start.getMonth()]} - ${end.getDate()} ${months[end.getMonth()]} ${end.getFullYear()}`;
};

// Static inspector-type mapping
export const INSPECTOR_TYPE_MAP = {
  'SHAHRUKH': '3rd Party',
  'NIKHIL DEEP': '3rd Party',
  'LAKSHYA SHARMA': '3rd Party',
  'GURUCHARAN YADAV': '3rd Party',
  'SATGURU PRASAD': '3rd Party',
  'NARESHKUMAR JAYARAMAN': '3rd Party',
  'PARASURAM': '3rd Party',
  'ASHUTOSH': '3rd Party',
  'MANPREET BAKSHI': '3rd Party',
  'DANISH QAMAR': '3rd Party',
  'RIZKY DWI': '3rd Party',
  'DAVESH': '3rd Party',
  'ILHAM': '3rd Party',
  'FADZAL': '3rd Party',
  'NIRMAL': '3rd Party',
  'SUMAN': '3rd Party',
  'BOYKE FERDIAN': '3rd Party',
  'AGISTA RANZA ANJARI': 'PSI LV.2',
  'HILHAM MUAZAM AUDA': 'PSI LV.2',
  'AZZI FATHURIHMAN': 'PSI LV.2',
  'RIVDA NOOR MAULIDYA': 'PSI LV.2',
  'ARUN': '3rd Party',
  'HARIS': '3rd Party',
  'M. ARIF SIDDIQ': '3rd Party',
  'SEPTI': '3rd Party',
  'MUNINDRA': '3rd Party',
  'IDA NUR MALLA': 'PSI LV.2',
  'UUN SEFTY WIDYA ASTUTI': 'PSI LV.2',
  'NOOR ROKHMAH': 'PSI LV.2',
  'AZIZAH': 'PSI LV.2',
  'ADRY RIZKI': '3rd Party',
  'SHIVAM JADON': '3rd Party',
  'DEEPAK': '3rd Party',
  'REKA ARIBOWO': 'PSI LV.2',
  'DADAN KHUSNUDZAN': '3rd Party',
  'ARIF SIDDIQ': '3rd Party',
  'NIKHIL': '3rd Party',
  'ILHAM': '3rd Party',
  'NIRMAL': '3rd Party',
  'SATGURU PRASAD': '3rd Party',
  'MANPREET BAKSHI': '3rd Party',
  'LAKSHYA SHARMA': '3rd Party',
  'SHAHRUKH': '3rd Party',
  'NIKHIL DEEP': '3rd Party',
};

export const getInspectorType = (inspectorName, item) => {
  let targetItem = null;
  let nameStr = null;

  if (typeof inspectorName === 'object' && inspectorName !== null) {
    targetItem = inspectorName;
  } else {
    nameStr = inspectorName;
    if (typeof item === 'object' && item !== null) {
      targetItem = item;
    }
  }

  // 1. Check direct sheet column if available (e.g., type_inspection, type inspection, inspection_type, inspector_type, etc.)
  if (targetItem) {
    const typeKey = findKey(
      targetItem,
      'type_inspection',
      'type inspection',
      'inspection_type',
      'inspector_type',
      'type_inspector',
      'type'
    );

    if (typeKey && targetItem[typeKey] && String(targetItem[typeKey]).trim() !== '' && String(targetItem[typeKey]).trim() !== '-') {
      const val = String(targetItem[typeKey]).trim().toUpperCase();
      if (isT1qmType(val)) return 'T1QM';
      if (val.replace(/\s+/g, '').startsWith('T1QM')) return null;
      // Exact CFA match / CFA check
      if (val.includes('CFA')) return 'CFA';
      // Exact PSI or PSI LV.1 / LV.2 match
      if (val === 'PSI LV.1' || val.includes('PSI LV.1') || val.includes('PSI LV. 1') || val.includes('PSI LV1')) return 'PSI LV.1';
      if (val === 'PSI' || val.includes('PSI LV.2') || val.includes('PSI LV. 2') || val.includes('PSI LV2')) return 'PSI LV.2';
      // AQL 3rd Party variants: "AQL3rd Party", "AQL 3rd Party", "3rd Party", etc.
      if (val.includes('AQL') || val.includes('3RD PARTY') || val.includes('3R PARTY')) return '3rd Party';
      // Return 100% Inline directly or other types directly so they don't fall through to static lookup
      return '100% Inline';
    }

    if (!nameStr) {
      const inspKey = findKey(targetItem, 'inspector', 'inspector_name', 'name');
      if (inspKey) nameStr = targetItem[inspKey];
    }
  }

  // 2. Fallback to inspector name lookup in static map
  if (!nameStr) return null;
  const normalized = String(nameStr).trim().toUpperCase();
  return INSPECTOR_TYPE_MAP[normalized] || null;
};

// A defect photo value is usable when it is non-empty and not a placeholder.
// AppSheet spreadsheet rows fill every link{n} column with a file URL even when
// no photo was taken — those end in an empty `fileName=` and must be skipped.
export const isUsablePhotoUrl = (value) => {
  if (!value) return false;
  const str = String(value).trim();
  if (!str || str === '-') return false;
  if (/[?&]fileName=(&|$)/i.test(str)) return false;
  return true;
};

// Trend Defect groups (all dashboard tabs except CFA Validation).
// SOILING = Contamination + over cementing defects:
//   CONTAMINATION ... (also the CFA sheet typos "CONTAMINATON", "CONTAMINTION", "CONTAMNATION"), OVER CEMENTING /
//   OVERCEMENT / OVER CEMENTING OR PRIMING, OVERFLOWING CEMENT.
// BONDING = Bonding defects: BONDING GAP (<=4mm, >4mm, >2mm) and plain BONDING.
// Delamination is not included. Matched by name so it works for m100 and sheet rows.
export const TREND_DEFECT_GROUPS = [
  { key: 'SOILING', label: 'Soiling', match: (name) => /CONTAMIN|CONTAMNATION|OVER\s*CEMENT|OVERFLOWING\s*CEMENT/i.test(name) },
  { key: 'BONDING', label: 'Bonding', match: (name) => /BONDING/i.test(name) },
];

// defects: [{ name, value }] → [{ key, label, total, items: [{ name, value }] }]
export const groupTrendDefects = (defects = []) => TREND_DEFECT_GROUPS.map((group) => {
  const items = defects
    .filter((d) => d && d.name && group.match(String(d.name)) && Number(d.value) > 0)
    .map((d) => ({ name: d.name, value: Number(d.value) }))
    .sort((a, b) => b.value - a.value);
  return { key: group.key, label: group.label, total: items.reduce((sum, d) => sum + d.value, 0), items };
});

// Tabs whose Trend Defect numerator is the row's Total Defect instead of the group's defect qty.
export const TREND_TOTAL_DEFECT_TABS = [];
export const usesTotalDefectTrend = (tab) => TREND_TOTAL_DEFECT_TABS.includes(tab);

// Soiling defects left out of the Trend Defect:
// None: LACE / VELCRO / SPEED LACE : CONTAMINATION and OVERFLOWING CEMENT count as Soiling on every tab.
const TREND_SOILING_EXCLUDE = {
};
export const trendSoilingExclude = (tab) => TREND_SOILING_EXCLUDE[tab];

// Trend Defect bar data, computed from inspection rows.
// Default (CFA, PSI LV.1, PSI LV.2, T1QM), per group (Soiling / Bonding):
//   qty        = sum of that group's defect qty
//   inspection = sum of inspectionKey (qty_inspection, or sample_lot for CFA) over the
//                rows that contain at least one defect of that group
// Total Defect mode (totalDefectKey given — 3rd Party), per group:
//   every defect slot of the group adds its row's inspectionKey and totalDefectKey, so a row
//   with 3 Soiling defects counts 3 times (same as the Inspection_Performance Cell report);
//   soilingExclude (trendSoilingExclude(tab)) drops defect names from Soiling
// rate = qty / inspection * 100
// Example (CFA, F2-4, 15-21 Nov 2026): Bonding inspection = 830, Soiling = 1205 sample lot.
// Example (PSI LV.2 Supporting, F4-16, 15-21 Nov 2026): Soiling 456 / 981 = 46,5%.
// includeDefect(name) optionally limits the defects (dashboard Defect Name filter).
export const computeTrendDefectFromRows = (rows = [], { inspectionKey, totalDefectKey, soilingExclude, includeDefect } = {}) => {
  if (totalDefectKey) return computeTotalDefectTrend(rows, { inspectionKey, totalDefectKey, soilingExclude, includeDefect });
  const probe = buildKeyProbe(rows);
  const slots = [];
  for (let i = 1; i <= 25; i++) {
    const nameKey = findKey(probe, `defect_name_${i}`, `defect name ${i}`, `defectname${i}`);
    const qtyKey = findKey(probe, `qty_defect_${i}`, `qty defect ${i}`, `qtydefect${i}`);
    if (nameKey && qtyKey) slots.push([nameKey, qtyKey]);
  }
  const groups = TREND_DEFECT_GROUPS.map((g) => (g.key === 'SOILING' && soilingExclude
    ? { ...g, match: (name) => g.match(name) && !soilingExclude.test(name) }
    : g));
  const totals = groups.map((g) => ({ key: g.key, label: g.label, qty: 0, inspection: 0 }));
  rows.forEach((row) => {
    const hit = new Set();
    slots.forEach(([nameKey, qtyKey]) => {
      const name = String(row[nameKey] || '').trim();
      const qty = parseNumber(row[qtyKey]);
      if (!name || name === '-' || qty <= 0) return;
      if (includeDefect && !includeDefect(name)) return;
      groups.forEach((g, idx) => {
        if (g.match(name)) { totals[idx].qty += qty; hit.add(idx); }
      });
    });
    const inspection = inspectionKey ? parseNumber(row[inspectionKey]) : 0;
    hit.forEach((idx) => { totals[idx].inspection += inspection; });
  });
  return totals.map((t) => ({ ...t, rate: t.inspection > 0 ? (t.qty / t.inspection) * 100 : 0 }));
};

const computeTotalDefectTrend = (rows, { inspectionKey, totalDefectKey, soilingExclude, includeDefect }) => {
  const groups = TREND_DEFECT_GROUPS.map((g) => (g.key === 'SOILING' && soilingExclude
    ? { ...g, match: (name) => g.match(name) && !soilingExclude.test(name) }
    : g));
  const probe = buildKeyProbe(rows);
  const nameKeys = [];
  for (let i = 1; i <= 25; i++) {
    const nameKey = findKey(probe, `defect_name_${i}`, `defect name ${i}`, `defectname${i}`);
    if (nameKey) nameKeys.push(nameKey);
  }
  const totals = groups.map((g) => ({ key: g.key, label: g.label, qty: 0, inspection: 0 }));
  rows.forEach((row) => {
    const inspection = inspectionKey ? parseNumber(row[inspectionKey]) : 0;
    const totalDefect = parseNumber(row[totalDefectKey]);
    nameKeys.forEach((nameKey) => {
      const name = String(row[nameKey] || '').trim();
      if (!name || name === '-') return;
      if (includeDefect && !includeDefect(name)) return;
      groups.forEach((g, idx) => {
        if (g.match(name)) { totals[idx].qty += totalDefect; totals[idx].inspection += inspection; }
      });
    });
  });
  return totals.map((t) => ({ ...t, rate: t.inspection > 0 ? (t.qty / t.inspection) * 100 : 0 }));
};

// Y axis for the Trend Defect % chart: a round max and evenly spaced ticks (max 4 steps)
export const trendPercentTicks = (maxRate = 0) => {
  const target = Math.max(Number(maxRate) || 0, 0.1) * 1.2;
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
  const step = steps.find((s) => target / s <= 4) || 100;
  const count = Math.ceil(target / step);
  return Array.from({ length: count + 1 }, (_, i) => Number((i * step).toFixed(2)));
};

// "1,25%" style label (Indonesian decimal comma, trailing zeros dropped)
export const formatAxisPercent = (value) => `${String(Number((Number(value) || 0).toFixed(2))).replace('.', ',')}%`;

// Defect Area rows (Summary page, PSI LV.2 Supporting Report): one row per defect slot
// with qty > 0. Photo = first usable photo of that slot (3 photo columns per defect:
// link1-3 for defect 1, link4-6 for defect 2, ...).
// includeDefect(name) optionally limits the defects (dashboard Defect Name filter).
export const buildDefectAreaRows = (data = [], rawData = [], { includeDefect } = {}) => {
  if (!data.length) return [];
  const probe = buildKeyProbe(data, rawData);
  const dateKey = findKey(probe, 'date');
  const poKey = findKey(probe, 'po');
  const articleKey = findKey(probe, 'article');
  const modelKey = findKey(probe, 'model');
  const slots = [];
  for (let i = 1; i <= 25; i++) {
    const nameKey = findKey(probe, `defect_name_${i}`, `defect name ${i}`, `defectname${i}`);
    const qtyKey = findKey(probe, `qty_defect_${i}`, `qty defect ${i}`, `qtydefect${i}`);
    if (!nameKey || !qtyKey) continue;
    const photoKeys = [0, 1, 2]
      .map((offset) => { const slot = (i - 1) * 3 + 1 + offset; return findKey(probe, `link${slot}`, `photo${slot}`); })
      .filter(Boolean);
    slots.push({ nameKey, qtyKey, photoKeys });
  }
  const text = (row, key) => (key ? String(row[key] ?? '').trim() : '');
  const out = [];
  data.forEach((row) => {
    slots.forEach(({ nameKey, qtyKey, photoKeys }) => {
      const name = text(row, nameKey);
      const qty = parseNumber(row[qtyKey]);
      if (!name || name === '-' || name === 'NO DATA' || qty <= 0) return;
      if (includeDefect && !includeDefect(name)) return;
      out.push({
        date: text(row, dateKey),
        po: text(row, poKey),
        article: text(row, articleKey),
        model: text(row, modelKey),
        defectName: name,
        qty,
        photoUrl: photoKeys.map((k) => row[k]).find(isUsablePhotoUrl) || null,
      });
    });
  });
  // Dates come as DD/MM/YYYY (sheet / m100) or YYYY-MM-DD: sort on YYYYMMDD.
  const dateSortKey = (d) => { const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + m[2].padStart(2, '0') + m[1].padStart(2, '0') : d.replace(/-/g, ''); };
  return out.sort((a, b) => dateSortKey(a.date).localeCompare(dateSortKey(b.date)) || a.po.localeCompare(b.po) || b.qty - a.qty);
};

// Spreadsheet column names that differ from the m100 DB rows → m100 names.
// rawData mixes both sources and many views resolve column keys from one row
// (often an m100 row), so a sheet row with "a-grade" / "defect_name1" read 0 / no defect.
const SHEET_KEY_RENAMES = [
  [/^a-grade$/, () => 'total_a_grade'],
  [/^b-grade$/, () => 'b_grade'],
  [/^defect_name(\d+)$/, (n) => `defect_name_${n}`],
  [/^defect_classification_(\d+)$/, (n) => `classification_${n}`],
];
export const canonicalizeSheetRow = (row) => {
  const out = {};
  Object.entries(row).forEach(([key, value]) => {
    let target = key;
    for (const [re, to] of SHEET_KEY_RENAMES) {
      const m = key.match(re);
      if (m) { target = to(m[1]); break; }
    }
    // The raw inspection sheet has an unnamed date column (blank header).
    // Papa Parse yields it as key "" — normalize it to "date" so date filters work.
    if (target === key && !String(key).trim() && !Object.prototype.hasOwnProperty.call(row, 'date')) {
      target = 'date';
    }
    if (target !== key && Object.prototype.hasOwnProperty.call(row, target)) target = key; // never overwrite a real column
    out[target] = value;
  });
  return out;
};
