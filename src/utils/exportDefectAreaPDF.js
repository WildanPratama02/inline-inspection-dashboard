import jsPDF from 'jspdf';
import { formatDateStr } from './dataUtils.js';

// Same proxy as the dashboard photos (vite.config.js / server/index.mjs).
export const toPhotoProxyUrl = (url) => (url ? url.replace('https://www.appsheet.com', '/appsheet-img') : null);

const loadPhoto = async (url) => {
  try {
    const res = await fetch(toPhotoProxyUrl(url), { cache: 'no-store' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUri = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (!dataUri) return null;
    // Re-encode as JPEG through a canvas: jsPDF only takes JPEG/PNG and needs the size.
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUri;
    });
    const scale = Math.min(1, 480 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
};

const COLUMNS = [
  { key: 'no', label: 'No', width: 28 },
  { key: 'date', label: 'Date', width: 70 },
  { key: 'po', label: 'PO', width: 80 },
  { key: 'article', label: 'Article', width: 70 },
  { key: 'model', label: 'Model', width: 120 },
  { key: 'defectName', label: 'Defect Name', width: 220 },
  { key: 'qty', label: 'Qty Defect', width: 50 },
  { key: 'photo', label: 'Photo Defect', width: 144 },
];
const ROW_H = 84;
const HEAD_H = 20;
const MARGIN = 20;

// rows: buildDefectAreaRows() output. header: { title, date, factory, cell, po, model }.
export const exportDefectAreaPDF = async (rows, header = {}, filename = 'Defect_Area.pdf', onProgress) => {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const tableW = COLUMNS.reduce((s, c) => s + c.width, 0);
  const x0 = (pageW - tableW) / 2;

  const photos = new Map();
  const urls = [...new Set(rows.map((r) => r.photoUrl).filter(Boolean))];
  for (let i = 0; i < urls.length; i++) {
    onProgress?.(i + 1, urls.length);
    photos.set(urls[i], await loadPhoto(urls[i]));
  }

  const drawTitle = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(26, 15, 90);
    pdf.text(`${header.title || 'INSPECTION'} — DEFECT AREA`, MARGIN, MARGIN + 10);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(60);
    const meta = `Date: ${header.date || 'ALL'}   Factory: ${header.factory || 'ALL'}   Cell: ${header.cell || 'ALL'}   PO: ${header.po || 'ALL'}   Model: ${header.model || 'ALL'}`;
    pdf.text(pdf.splitTextToSize(meta, pageW - MARGIN * 2)[0], MARGIN, MARGIN + 24);
    return MARGIN + 34;
  };
  const drawHead = (y) => {
    let x = x0;
    pdf.setFillColor(26, 15, 90);
    pdf.rect(x0, y, tableW, HEAD_H, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(255);
    COLUMNS.forEach((c) => { pdf.text(c.label, x + c.width / 2, y + 13, { align: 'center' }); x += c.width; });
    return y + HEAD_H;
  };

  let y = drawHead(drawTitle());
  if (!rows.length) {
    pdf.setTextColor(120);
    pdf.text('No defect data for the current filters.', pageW / 2, y + 20, { align: 'center' });
  }
  rows.forEach((row, idx) => {
    if (y + ROW_H > pageH - MARGIN) { pdf.addPage(); y = drawHead(drawTitle()); }
    const values = { ...row, no: String(idx + 1), date: formatDateStr(row.date) || row.date };
    let x = x0;
    pdf.setDrawColor(200);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(30);
    COLUMNS.forEach((c) => {
      pdf.rect(x, y, c.width, ROW_H);
      if (c.key === 'photo') {
        const p = row.photoUrl ? photos.get(row.photoUrl) : null;
        if (p) {
          const s = Math.min((c.width - 8) / p.width, (ROW_H - 8) / p.height);
          const w = p.width * s; const h = p.height * s;
          pdf.addImage(p.data, 'JPEG', x + (c.width - w) / 2, y + (ROW_H - h) / 2, w, h);
        } else {
          pdf.setTextColor(150);
          pdf.text('No photo', x + c.width / 2, y + ROW_H / 2 + 3, { align: 'center' });
          pdf.setTextColor(30);
        }
      } else {
        const lines = pdf.splitTextToSize(String(values[c.key] || '-'), c.width - 8).slice(0, 7);
        const top = y + ROW_H / 2 - ((lines.length - 1) * 10) / 2 + 3;
        pdf.text(lines, x + c.width / 2, top, { align: 'center', lineHeightFactor: 1.25 });
      }
      x += c.width;
    });
    y += ROW_H;
  });

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(7);
    pdf.setTextColor(120);
    pdf.text(`Page ${i} / ${pages}`, pageW - MARGIN, pageH - 8, { align: 'right' });
  }
  pdf.save(filename);
};
