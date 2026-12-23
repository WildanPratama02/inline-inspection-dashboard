import assert from 'node:assert/strict';
import test from 'node:test';
import { TREND_DEFECT_GROUPS, computeTrendDefectFromRows, trendSoilingExclude, usesTotalDefectTrend, formatAxisPercent, trendPercentTicks, getInspectorType, groupTrendDefects, isUsablePhotoUrl, getT1qmInspectionTypes, getT1qmStatusCounts, isT1qmDateAnomaly, isT1qmType, matchesT1qmInspectionType, normalizeDefectName, parseNumber, parseLocalDate, isDateInRange, findDateKey, pickLatestISODate, canonicalizeSheetRow } from './dataUtils.js';

test('groups only the supported T1QM inspection types', () => {
  for (const type of ['T1QM 1', 'T1QM 2', 'T1QM 3']) {
    assert.equal(getInspectorType({ type_inspection: type }), 'T1QM');
  }

  assert.notEqual(getInspectorType({ type_inspection: 'T1QM validation' }), 'T1QM');
  assert.notEqual(getInspectorType({ type_inspection: 'T1QM 4' }), 'T1QM');
});

test('identifies the anomalous T1QM date without excluding neighboring dates', () => {
  assert.equal(isT1qmDateAnomaly('28/08/2008'), true);
  assert.equal(isT1qmDateAnomaly('2008-08-28'), true);
  assert.equal(isT1qmDateAnomaly('28/08/2026'), false);
  assert.equal(isT1qmDateAnomaly(''), false);
});

test('recognizes supported T1QM labels despite whitespace and case differences', () => {
  assert.equal(isT1qmType('t1qm 1'), true);
  assert.equal(isT1qmType('T1QM2'), true);
  assert.equal(isT1qmType('T1QM 3'), true);
  assert.equal(isT1qmType('T1QM validation'), false);
  assert.equal(isT1qmType('T1QM 4'), false);
});

test('lists and matches only selected official T1QM inspection types', () => {
  const rows = [
    { type_inspection: 'T1QM 2' },
    { type_inspection: 'T1QM 1' },
    { type_inspection: 'T1QM 2' },
    { type_inspection: 'T1QM 3' },
    { type_inspection: 'T1QM Validation' },
  ];

  assert.deepEqual(getT1qmInspectionTypes(rows), ['T1QM 1', 'T1QM 2', 'T1QM 3']);
  assert.equal(matchesT1qmInspectionType('T1QM 2', ['T1QM 2']), true);
  assert.equal(matchesT1qmInspectionType('T1QM2', ['T1QM 2']), true);
  assert.equal(matchesT1qmInspectionType('T1QM 1', ['T1QM 2']), false);
  assert.equal(matchesT1qmInspectionType('T1QM 3', []), true);
});

test('counts T1QM pass, fail, and missing statuses separately', () => {
  assert.deepEqual(getT1qmStatusCounts([
    { status_po: 'PASS' },
    { status_po: 'FAIL' },
    { status_po: '' },
    { status_po: 'UNKNOWN' },
  ]), { pass: 1, fail: 1, unknown: 2 });
});

test('normalizes T1QM defect labels across case and whitespace differences', () => {
  assert.equal(normalizeDefectName('  Poor   Shape '), 'POOR SHAPE');
  assert.equal(normalizeDefectName('poor shape'), 'POOR SHAPE');
});

test('does not parse digits embedded in image paths as defect quantities', () => {
  assert.equal(parseNumber('DATA_INSPECTION_Images/429368af.PHOTO4.022349.jpg'), 0);
  assert.equal(parseNumber('1.234'), 1234);
  assert.equal(parseNumber('1,5'), 1.5);
});
test('skips AppSheet photo links with an empty fileName', () => {
  const base = 'https://www.appsheet.com/template/gettablefileurl?appName=APP&tableName=DATA_INSPECTION&fileName=';
  assert.equal(isUsablePhotoUrl(base), false);
  assert.equal(isUsablePhotoUrl(`${base}DATA_INSPECTION_Images/a.PHOTO1.jpg`), true);
  assert.equal(isUsablePhotoUrl('/photos/2026/11/a.jpg'), true);
  assert.equal(isUsablePhotoUrl('-'), false);
  assert.equal(isUsablePhotoUrl(''), false);
});

test('groups contamination and over cementing as Soiling, bonding as Bonding', () => {
  const groups = groupTrendDefects([
    { name: 'CONTAMINATION (STAINS, CEMENT, etc.) (>2 dots, >=2mm)', value: 60 },
    { name: 'CONTAMINATON', value: 1 },
    { name: 'OVER CEMENTING OR PRIMING ( YELLOWING OR DISCOLORATION)', value: 39 },
    { name: 'OVERCEMENT', value: 5 },
    { name: 'OVERFLOWING CEMENT (>0.5MM)', value: 2 },
    { name: 'BONDING GAP (<=4mm)', value: 55 },
    { name: 'BONDING GAP (>4mm)', value: 70 },
    { name: 'BONDING GAP', value: 10 },
    { name: 'COMPONENTS DELAMINATION (>4mm length and depth)', value: 3 },
    { name: 'POOR CEMENTING SOCKLINER TO INSOLE BOARD', value: 4 },
  ]);
  assert.deepEqual(groups.map((g) => [g.label, g.total, g.items.length]), [['Soiling', 107, 5], ['Bonding', 135, 3]]);
  assert.equal(groups[1].items[0].name, 'BONDING GAP (>4mm)');
});

test('trend defect rate divides by the inspection qty of rows that have the group defect', () => {
  const rows = [
    { sample_lot: 125, defect_name_1: 'BONDING GAP', qty_defect_1: 4, defect_name_2: 'CONTAMINATION', qty_defect_2: 1 },
    { sample_lot: 200, defect_name_1: 'BONDING GAP (<=4mm)', qty_defect_1: 2 },
    { sample_lot: 300, defect_name_1: 'OVER CEMENTING', qty_defect_1: 3 },
    { sample_lot: 500, defect_name_1: 'OFF CENTER', qty_defect_1: 9 },
  ];
  const res = computeTrendDefectFromRows(rows, { inspectionKey: 'sample_lot' });
  assert.deepEqual(res.map((r) => [r.label, r.qty, r.inspection]), [['Soiling', 4, 425], ['Bonding', 6, 325]]);
  assert.equal(res[1].rate, (6 / 325) * 100);
  const filtered = computeTrendDefectFromRows(rows, { inspectionKey: 'sample_lot', includeDefect: (n) => n === 'BONDING GAP' });
  assert.deepEqual(filtered.map((r) => [r.qty, r.inspection, r.rate]), [[0, 0, 0], [4, 125, 3.2]]);
});

test('trend defect rate uses the Total Defect of rows that have the group defect (PSI LV.2 / 3rd Party)', () => {
  // 3rd Party, 15-21 Nov 2026: F3-13 Bonding = 18 / 80 = 22,5%; F1-4 Bonding = 13 / 125 = 10,4%
  const rows = [
    { qty_inspection: 80, total_defect: 18, defect_name_1: 'BONDING GAP', qty_defect_1: 4, defect_name_2: 'OFF CENTER', qty_defect_2: 14 },
    { qty_inspection: 125, total_defect: 13, defect_name_1: 'BONDING GAP (<=4mm)', qty_defect_1: 3, defect_name_2: 'CONTAMINATION', qty_defect_2: 2 },
    { qty_inspection: 125, total_defect: 9, defect_name_1: 'CONTAMINATION', qty_defect_1: 3 },
    { qty_inspection: 500, total_defect: 40, defect_name_1: 'OFF CENTER', qty_defect_1: 40 },
  ];
  const res = computeTrendDefectFromRows(rows, { inspectionKey: 'qty_inspection', totalDefectKey: 'total_defect' });
  assert.deepEqual(res.map((r) => [r.label, r.qty, r.inspection]), [['Soiling', 22, 250], ['Bonding', 31, 205]]);
  const onlyF313 = computeTrendDefectFromRows(rows.slice(0, 1), { inspectionKey: 'qty_inspection', totalDefectKey: 'total_defect' });
  assert.equal(onlyF313[1].rate, 22.5);
  // Each matching defect slot counts its row again; LACE contamination and OVERFLOWING CEMENT are Soiling
  const multi = [
    {
      qty_inspection: 327, total_defect: 152,
      defect_name_1: 'CONTAMINATION BOTTOM (Stains) (<2 dots, <2mm)', defect_name_2: 'OVER CEMENTING OR PRIMING (<4mm length, <2mm width)',
      defect_name_3: 'CONTAMINATION (Stains, printing mark) (>2 dots, >=2mm)', defect_name_4: 'LACE / VELCRO / SPEED LACE : CONTAMINATION',
      defect_name_5: 'OVERFLOWING CEMENT (>0.5MM)', defect_name_6: 'BONDING GAP (<=4mm)',
    },
  ];
  const psi = computeTrendDefectFromRows(multi, { inspectionKey: 'qty_inspection', totalDefectKey: 'total_defect', soilingExclude: trendSoilingExclude('PSI LV.2') });
  assert.deepEqual(psi.map((r) => [r.label, r.qty, r.inspection]), [['Soiling', 760, 1635], ['Bonding', 152, 327]]);
  // 3rd Party: same result
  const party3 = computeTrendDefectFromRows(multi, { inspectionKey: 'qty_inspection', totalDefectKey: 'total_defect', soilingExclude: trendSoilingExclude('3rd Party') });
  assert.deepEqual(party3.map((r) => [r.qty, r.inspection]), [[760, 1635], [152, 327]]);
  assert.equal(usesTotalDefectTrend('3rd Party'), false);
  assert.equal(usesTotalDefectTrend('CFA') || usesTotalDefectTrend('PSI LV.1') || usesTotalDefectTrend('PSI LV.2') || usesTotalDefectTrend('T1QM'), false);
});

test('builds round percent ticks for the trend chart', () => {
  assert.deepEqual(trendPercentTicks(10.1), [0, 5, 10, 15]);
  assert.deepEqual(trendPercentTicks(1.6), [0, 0.5, 1, 1.5, 2]);
  assert.deepEqual(trendPercentTicks(0), [0, 0.05, 0.1, 0.15]);
  assert.equal(formatAxisPercent(0.25), '0,25%');
  assert.equal(formatAxisPercent(15), '15%');
});

test('trend groups follow the CFA defect filter lists (Bonding / Soiling)', () => {
  const groupOf = (name) => (TREND_DEFECT_GROUPS.find((g) => g.match(name)) || {}).key || null;
  ['BONDING', 'BONDING GAP', 'BONDING GAP (<=4mm)', 'BONDING GAP (>4mm)']
    .forEach((name) => assert.equal(groupOf(name), 'BONDING', name));
  [
    'CONTAMINATION', 'CONTAMINATION (STAINS, CEMENT, etc.) (<2 dots, <2mm)',
    'CONTAMINATION (Stains, printing mark) (<2 dots, <2mm)', 'CONTAMINATION (Stains, printing mark) (>2 dots, >=2mm)',
    'CONTAMINATION 3 STRIPES', 'CONTAMINATION BOTTOM (Stains) (<2 dots, <2mm)', 'CONTAMINATION O/S', 'CONTAMINTION',
    'OVER CEMENTING', 'OVER CEMENTING OR PRIMING (<4mm length, <2mm width)', 'OVERCEMENTING',
    'CONTAMNATION', 'CONTAMNATION O/S',
  ].forEach((name) => assert.equal(groupOf(name), 'SOILING', name));
  ['BEDA WARNA EYESTAY', 'DAMAGE MATERIAL', 'DELAMINATION NO SEW', 'OFF CENTER', 'PADING SHAPE']
    .forEach((name) => assert.equal(groupOf(name), null, name));
});

test('PSI LV.2 trend = group qty defect / qty inspection (row counted once)', () => {
  const rows = [{ qty_inspection: 65, total_defect: 65,
    defect_name_1: 'UPPER APPEARANCE : CONTAMINATION', qty_defect_1: 20,
    defect_name_2: 'OVER CEMENTING OR PRIMING', qty_defect_2: 6,
    defect_name_3: 'BONDING GAP (<=4mm)', qty_defect_3: 14 }];
  const r = computeTrendDefectFromRows(rows, { inspectionKey: 'qty_inspection', soilingExclude: trendSoilingExclude('PSI LV.2') });
  assert.deepEqual(r.map((x) => [x.label, x.qty, x.inspection]), [['Soiling', 26, 65], ['Bonding', 14, 65]]);
});

test('LACE / VELCRO / SPEED LACE : CONTAMINATION counts as Soiling', () => {
  const rows = [{ qty_inspection: 100, defect_name_1: 'LACE / VELCRO / SPEED LACE : CONTAMINATION', qty_defect_1: 5 }];
  for (const tab of ['PSI LV.2', '3rd Party']) {
    const r = computeTrendDefectFromRows(rows, { inspectionKey: 'qty_inspection', soilingExclude: trendSoilingExclude(tab) });
    assert.deepEqual([r[0].qty, r[0].inspection], [5, 100]);
  }
});

test('builds one Defect Area row per defect slot with its photo', async () => {
  const { buildDefectAreaRows } = await import('./dataUtils.js');
  const rows = [{
    date: '2026-12-05', po: '0903581209', article: 'IH9795', model: 'GALAXY 8 W',
    defect_name_1: 'BONDING GAP', qty_defect_1: 14, link1: '-', link2: 'https://www.appsheet.com/a.jpg', link3: '',
    defect_name_2: 'CONTAMINATION', qty_defect_2: 26, link4: '', link5: '', link6: '',
    defect_name_3: '-', qty_defect_3: 0,
  }];
  const res = buildDefectAreaRows(rows, rows);
  assert.deepEqual(res.map((r) => [r.defectName, r.qty, r.photoUrl, r.article]), [
    ['CONTAMINATION', 26, null, 'IH9795'],
    ['BONDING GAP', 14, 'https://www.appsheet.com/a.jpg', 'IH9795'],
  ]);
  assert.equal(buildDefectAreaRows(rows, rows, { includeDefect: (n) => n === 'BONDING GAP' }).length, 1);
});

test('renames spreadsheet columns to the m100 names', async () => {
  const row = canonicalizeSheetRow({ 'a-grade': '105', 'b-grade': '2', defect_name1: 'X', defect_name12: 'Y', defect_classification_1: 'MINOR', qty_defect_1: '2', defect1: 'ADD' });
  assert.deepEqual(row, { total_a_grade: '105', b_grade: '2', defect_name_1: 'X', defect_name_12: 'Y', classification_1: 'MINOR', qty_defect_1: '2', defect1: 'ADD' });
});

test('maps the sheet unnamed date column to date so date filters can read it', () => {
  const row = canonicalizeSheetRow({ id: 'abc', '': '22/12/2026', inspector: 'X', type_inspection: 'AQL3RD PARTY' });
  assert.equal(row.date, '22/12/2026');
  assert.equal(Object.prototype.hasOwnProperty.call(row, ''), false);
  assert.equal(findDateKey(row), 'date');
  assert.equal(findDateKey({ '': '22/12/2026' }), '');
});

test('parses DD/MM/YYYY and YYYY-MM-DD as local dates and filters inclusively', () => {
  assert.equal(parseLocalDate('22/12/2026').getDate(), 22);
  assert.equal(parseLocalDate('2026-12-22').getMonth(), 11);
  assert.equal(parseLocalDate('31/02/2026'), null);
  assert.equal(isDateInRange('22/12/2026', '2026-12-22', '2026-12-22'), true);
  assert.equal(isDateInRange('2026-12-22', '2026-12-22', '2026-12-22'), true);
  assert.equal(isDateInRange('21/12/2026', '2026-12-22', '2026-12-22'), false);
  assert.equal(isDateInRange('23/12/2026', '2026-12-22', '2026-12-22'), false);
  assert.equal(isDateInRange('', '2026-12-22', '2026-12-22'), false);
  assert.equal(isDateInRange('01/01/2000', 'ALL', 'ALL'), true);
});

test('picks today when available else the latest date across mixed row shapes', () => {
  const rows = [
    { date: '21/12/2026' },
    { '': '22/12/2026' },
    canonicalizeSheetRow({ '': '20/12/2026' }),
  ];
  assert.equal(pickLatestISODate(rows, '2026-12-23'), '2026-12-22');
  assert.equal(pickLatestISODate(rows, '2026-12-21'), '2026-12-21');
  assert.equal(pickLatestISODate([], '2026-12-23'), 'ALL');
});
