export interface BrandedReportAssessmentRow {
  studentName?: string;
  title: string;
  type: string;
  scale?: string;
  score: string;
  grade: string;
}

export interface BrandedReportPdfInput {
  studentName: string;
  subtitle?: string;
  approvedCount: number;
  averagePct: number | string;
  weakSpots?: Array<{ label: string; misses: number; total: number }>;
  rows: BrandedReportAssessmentRow[];
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Open a branded SMART WAY — Mr. Haitham Hussien print-to-PDF progress report window. */
export function openBrandedReportPdf(input: BrandedReportPdfInput): boolean {
  if (typeof window === 'undefined') return false;
  const popup = window.open('', '_blank', 'width=960,height=780');
  if (!popup) return false;

  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const rowsHtml =
    input.rows.length > 0
      ? input.rows
          .map(
            (r) => `
      <tr>
        ${r.studentName ? `<td>${escapeHtml(r.studentName)}</td>` : ''}
        <td><strong>${escapeHtml(r.title)}</strong></td>
        <td><span class="pill">${escapeHtml(r.type)}</span></td>
        <td>${escapeHtml(r.scale || '—')}</td>
        <td><strong>${escapeHtml(r.score)}</strong></td>
        <td>${escapeHtml(r.grade)}</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:18px;">No approved assessments recorded yet.</td></tr>`;

  const weakHtml =
    input.weakSpots && input.weakSpots.length > 0
      ? `<div class="section">
          <h3>Priority Focus Areas</h3>
          <div class="weak-grid">
            ${input.weakSpots
              .slice(0, 6)
              .map(
                (w) => `
              <div class="weak-card">
                <span>${escapeHtml(w.label)}</span>
                <strong>${w.misses} missed / ${w.total}</strong>
              </div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SMART WAY Progress Report — ${escapeHtml(input.studentName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #13294B; margin: 0; padding: 28px; background: #fff; }
    .banner { background: #163252; color: #fff; padding: 22px 26px; border-radius: 14px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #bae6fd; font-weight: 700; }
    h1 { margin: 6px 0 2px; font-size: 22px; }
    .sub { font-size: 13px; color: #e2e8f0; margin: 0; }
    .meta { text-align: right; font-size: 11px; color: #cbd5e1; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 18px 0; }
    .kpi { border: 1px solid #dce5f0; border-radius: 12px; padding: 14px; background: #f8fafc; }
    .kpi label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; display: block; }
    .kpi strong { font-size: 22px; color: #163252; display: block; margin-top: 4px; }
    .section { margin-top: 20px; }
    .section h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #163252; border-bottom: 2px solid #eef4fa; padding-bottom: 6px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; padding: 9px 10px; background: #eef4fa; color: #163252; font-size: 10px; text-transform: uppercase; }
    td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; background: #eef2ff; color: #3730a3; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .weak-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .weak-card { display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; border: 1px solid #fecdd3; background: #fff1f2; border-radius: 8px; font-size: 12px; }
    .weak-card strong { color: #9f1239; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    @media print { body { padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="banner">
    <div>
      <div class="brand">SMART WAY &middot; Mr. Haitham Hussien IGCSE Mathematics</div>
      <h1>Official Progress Report: ${escapeHtml(input.studentName)}</h1>
      <p class="sub">${escapeHtml(input.subtitle || 'Cambridge (0580/0980) & Pearson Edexcel (4MA1/4XMA1)')}</p>
    </div>
    <div class="meta">
      <div>mr-haithamhussein.com</div>
      <div>Generated: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><label>Approved Assessments</label><strong>${input.approvedCount}</strong></div>
    <div class="kpi"><label>Overall Average</label><strong>${escapeHtml(input.averagePct)}${typeof input.averagePct === 'number' ? '%' : ''}</strong></div>
    <div class="kpi"><label>Records Included</label><strong>${input.rows.length}</strong></div>
  </div>

  ${weakHtml}

  <div class="section">
    <h3>Approved Assessment History</h3>
    <table>
      <thead>
        <tr>
          ${input.rows.some((r) => r.studentName) ? '<th>Student</th>' : ''}
          <th>Assessment</th>
          <th>Type</th>
          <th>Scale</th>
          <th>Score</th>
          <th>Grade</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>

  <div class="footer">
    <span>Approved by Mr. Haitham Hussien &middot; SMART WAY</span>
    <span>https://mr-haithamhussein.com</span>
  </div>

  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 250);
    });
  </script>
</body>
</html>`;

  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  return true;
}
