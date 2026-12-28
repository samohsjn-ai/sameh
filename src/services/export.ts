import * as XLSX from 'xlsx';

export function exportToExcel(filename: string, sheetName: string, rows: Record<string, unknown>[]) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 30));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function importExcelRows(file: File): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
}

/**
 * Generates an official Arabic RTL GOODIES EGYPT CHTURA printable PDF report
 * via a hidden iframe (works seamlessly inside sandboxed iframes without window.open/alert).
 */
export function printOfficialReport(params: {
  title: string;
  referenceNo: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  notes?: string;
  summaryItems?: { label: string; value: string | number }[];
}) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const issueDate = new Date().toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const escapeHtml = (val: string | number) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const summaryHtml = params.summaryItems?.length
    ? `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0;">
        ${params.summaryItems
          .map(
            (i) =>
              `<div style="border:1px solid #d1d5db;padding:10px;border-radius:6px;background:#f8fafc;">
                <div style="font-size:11px;color:#475569;">${escapeHtml(i.label)}</div>
                <div style="font-size:18px;font-weight:700;color:#111318;margin-top:4px;">${escapeHtml(i.value)}</div>
              </div>`
          )
          .join('')}
      </div>`
    : '';

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    body { font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif; color: #111318; padding: 28px; margin: 0; }
    .hdr { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #111318; padding-bottom:14px; margin-bottom:20px; }
    .brand { font-size:20px; font-weight:800; letter-spacing:0.5px; }
    .sub { font-size:12px; color:#475569; margin-top:3px; }
    .meta { text-align:left; font-size:11px; color:#334155; line-height:1.8; }
    h1 { font-size:18px; margin:0 0 6px; }
    table { width:100%; border-collapse:collapse; margin-top:14px; font-size:11.5px; }
    th { background:#111318; color:#fff; padding:8px 10px; text-align:right; border:1px solid #111318; }
    td { padding:7px 10px; border:1px solid #cbd5e1; vertical-align:top; }
    tr:nth-child(even) td { background:#f8fafc; }
    .notes { margin-top:18px; padding:12px; border:1px solid #cbd5e1; background:#f8fafc; font-size:12px; white-space:pre-wrap; }
    .footer { margin-top:28px; display:flex; justify-content:space-between; border-top:1px solid #cbd5e1; padding-top:14px; font-size:12px; }
    .sig { width:200px; text-align:center; border-top:1px dashed #64748b; padding-top:6px; margin-top:32px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div style="display:flex;align-items:center;gap:14px;">
      <img src="${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg" alt="GOODIES" style="width:58px;height:58px;border-radius:50%;object-fit:cover;border:2px solid #111318;" />
      <div>
        <div class="brand">GOODIES EGYPT CHTURA</div>
        <div class="sub">Integrated Pest Control Management System (IPM) — إدارة الجودة وسلامة الغذاء</div>
      </div>
    </div>
    <div class="meta">
      <div><strong>الرقم المرجعي:</strong> ${escapeHtml(params.referenceNo)}</div>
      <div><strong>تاريخ الإصدار:</strong> ${escapeHtml(issueDate)}</div>
    </div>
  </div>
  <h1>${escapeHtml(params.title)}</h1>
  ${params.subtitle ? `<div class="sub">${escapeHtml(params.subtitle)}</div>` : ''}
  ${summaryHtml}
  <table>
    <thead>
      <tr>${params.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${params.rows
        .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('')}
    </tbody>
  </table>
  ${params.notes ? `<div class="notes"><strong>ملاحظات وتوصيات:</strong><br/>${escapeHtml(params.notes)}</div>` : ''}
  <div class="footer">
    <div class="sig">توقيع مهندس الجودة</div>
    <div class="sig">اعتماد مدير الجودة</div>
    <div class="sig">ممثل شركة بافلي (Pavly)</div>
  </div>
</body>
</html>`;

  const docObj = iframe.contentWindow?.document;
  if (!docObj) return;
  docObj.open();
  docObj.write(html);
  docObj.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1500);
  }, 350);
}
