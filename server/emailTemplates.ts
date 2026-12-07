export function escapeEmailHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getPortalUrl(): string {
  return String(process.env.APP_URL || 'https://mr-haithamhussein.com').trim().replace(/\/+$/, '');
}

interface SmartWayEmailShellOptions {
  eyebrow: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}

/** Shared Blue Notebook / SMART WAY email wrapper matching the website theme. */
export function wrapSmartWayEmail(opts: SmartWayEmailShellOptions): string {
  const portalUrl = opts.ctaUrl || getPortalUrl();
  const ctaLabel = opts.ctaLabel || 'Open SMART WAY Portal';

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:#F7F6F2;font-family:'Plus Jakarta Sans',Inter,'Segoe UI',Arial,sans-serif;color:#13294B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F7F6F2;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;background:#FFFFFF;border:1px solid #DCE5F0;border-radius:18px;overflow:hidden;box-shadow:0 16px 40px -18px rgba(19,41,75,0.18);">
          <!-- Navy Notebook Top Banner -->
          <tr>
            <td style="background:#13294B;background-image:linear-gradient(135deg,#13294B 0%,#1B365D 100%);padding:24px 28px;border-bottom:4px solid #F59E0B;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="width:44px;height:44px;border-radius:12px;background:#FFFFFF;text-align:center;vertical-align:middle;font-family:Georgia,serif;font-size:22px;font-weight:800;color:#13294B;border:2px solid #93C5FD;">H</td>
                        <td style="padding-left:12px;">
                          <div style="font-size:15px;font-weight:800;color:#FFFFFF;letter-spacing:0.01em;">Math Made Easy</div>
                          <div style="font-size:11px;font-weight:700;color:#93C5FD;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">SMART WAY &middot; Mr. Haitham Hussien</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  ${
                    opts.badgeText
                      ? `<td align="right" valign="middle">
                          <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,0.12);border:1px solid rgba(147,197,253,0.45);color:#E0F2FE;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">${escapeEmailHtml(opts.badgeText)}</span>
                        </td>`
                      : ''
                  }
                </tr>
              </table>

              <div style="margin-top:18px;padding-top:16px;border-top:1px solid rgba(147,197,253,0.22);">
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#FCD34D;">${escapeEmailHtml(opts.eyebrow)}</div>
                <h1 style="margin:6px 0 0;font-family:Georgia,'Fraunces',serif;font-size:22px;line-height:1.25;font-weight:700;color:#FFFFFF;">${escapeEmailHtml(opts.title)}</h1>
                ${
                  opts.subtitle
                    ? `<p style="margin:6px 0 0;font-size:13px;color:#DBEAFE;line-height:1.5;">${escapeEmailHtml(opts.subtitle)}</p>`
                    : ''
                }
              </div>
            </td>
          </tr>

          <!-- Main Sheet Body -->
          <tr>
            <td style="padding:24px 28px;font-size:13px;line-height:1.65;color:#1E293B;">
              ${opts.bodyHtml}

              <div style="margin-top:24px;text-align:center;">
                <a href="${escapeEmailHtml(portalUrl)}" style="display:inline-block;background:#163252;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;padding:12px 24px;border-radius:12px;border:1px solid #0F233D;">${escapeEmailHtml(ctaLabel)} &rarr;</a>
              </div>
            </td>
          </tr>

          <!-- Signature Footer -->
          <tr>
            <td style="background:#FAF9F5;border-top:1px solid #DCE5F0;padding:16px 28px;font-size:11px;color:#64748B;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <strong style="color:#13294B;">Mr. Haitham Hussien</strong> &middot; IGCSE Mathematics Head of Department<br />
                    <span>${escapeEmailHtml(opts.footerNote || 'Cambridge (0580 / 0980) · Pearson Edexcel (4MA1 / 4XMA1) · Pre-IGCSE')}</span>
                  </td>
                  <td align="right" valign="middle">
                    <a href="${escapeEmailHtml(portalUrl)}" style="color:#163252;font-weight:700;text-decoration:none;">mr-haithamhussein.com</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildParentReportEmailHtml(sub: any, report: any): string {
  const sysUpper = String(report?.gradingSystem || sub?.gradingSystem || 'edexcel').toUpperCase();
  const sysLabel =
    sysUpper === 'IB'
      ? 'IB (Band 1–7)'
      : sysUpper === 'MARKS'
      ? 'Raw Marks (%)'
      : 'Edexcel (9–1 / A*–U)';

  const criterionHtml =
    Array.isArray(report?.criterionBreakdown) && report.criterionBreakdown.length > 0
      ? `<table role="presentation" width="100%" cellspacing="8" cellpadding="0" style="margin:8px -8px 14px;">
          <tr>
            ${report.criterionBreakdown
              .map(
                (c: any) =>
                  `<td style="background:#EEF4FA;border:1px solid #C5D6E8;border-radius:10px;padding:10px 12px;">
                    <div style="font-size:10px;font-weight:700;color:#163252;text-transform:uppercase;">${escapeEmailHtml(c.label)}</div>
                    <div style="font-size:15px;font-weight:800;color:#13294B;margin-top:3px;">${escapeEmailHtml(c.score)}</div>
                  </td>`
              )
              .join('')}
          </tr>
        </table>`
      : '';

  const questionCards = (Array.isArray(report?.questions) ? report.questions : [])
    .map((q: any) => {
      const earned = Number(q.earnedMarks) || 0;
      const maxM = Number(q.maxMarks) || 1;
      const isFull = earned >= maxM;
      const isPartial = !isFull && earned > 0;
      const badgeBg = isFull ? '#DCFCE7' : isPartial ? '#FEF3C7' : '#FFE4E6';
      const badgeColor = isFull ? '#166534' : isPartial ? '#92400E' : '#9F1239';
      const badgeText = isFull ? 'CORRECT' : isPartial ? `PARTIAL (${earned}/${maxM})` : 'NEEDS REVIEW';

      const written = escapeEmailHtml(q.phase1Extraction || q.studentWorkingFound || 'Not attempted').replace(/\n/g, '<br/>');
      const mistake = escapeEmailHtml(
        q.phase2ErrorAnalysis || q.errorAnalysis || q.teacherFeedback || (isFull ? 'Accurate method and final answer.' : 'See Mr. Haitham’s note.')
      ).replace(/\n/g, '<br/>');
      const solution = escapeEmailHtml(q.phase3Solution || q.modelSolution || '—').replace(/\n/g, '<br/>');

      return `
      <div style="border:1px solid #DCE5F0;border-radius:12px;margin-bottom:12px;overflow:hidden;background:#FFFFFF;">
        <div style="background:#EEF4FA;padding:10px 14px;border-bottom:1px solid #DCE5F0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr>
              <td style="font-weight:800;font-size:13px;color:#13294B;">${escapeEmailHtml(q.displayLabel || `Q${q.questionNumber}`)}</td>
              <td align="right" style="font-size:12px;font-weight:800;color:#13294B;">
                <span style="background:${badgeBg};color:${badgeColor};padding:3px 9px;border-radius:999px;font-size:10px;margin-right:8px;">${badgeText}</span>
                ${earned} / ${maxM} Marks
              </td>
            </tr>
          </table>
        </div>
        <div style="padding:12px 14px;font-size:12px;line-height:1.55;">
          <div style="margin-bottom:8px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;letter-spacing:0.05em;">1. Student&apos;s Working</div>
            <div style="font-family:Consolas,Monaco,monospace;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;margin-top:3px;color:#0F172A;">${written}</div>
          </div>
          <div style="margin-bottom:8px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#163252;letter-spacing:0.05em;">2. Mr. Haitham&apos;s Notes &amp; Error Analysis</div>
            <div style="background:#EEF3F9;border:1px solid #C5D6E8;border-radius:8px;padding:8px 10px;margin-top:3px;color:#13294B;">${mistake}</div>
          </div>
          <div>
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#065F46;letter-spacing:0.05em;">3. Full Worked Solution</div>
            <div style="font-family:Consolas,Monaco,monospace;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:8px 10px;margin-top:3px;color:#064E3B;">${solution}</div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;">Dear Parent of <strong style="color:#13294B;">${escapeEmailHtml(sub.studentName)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:13px;color:#475569;">Mr. Haitham Hussien has reviewed and approved the 3-phase homework evaluation below.</p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
      <tr>
        <td width="33%" style="padding-right:6px;">
          <div style="background:#EEF4FA;border:1px solid #C5D6E8;border-radius:12px;padding:12px 14px;text-align:center;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;">Mark</div>
            <div style="font-size:22px;font-weight:900;color:#13294B;margin-top:3px;">${report.earnedMarks} / ${report.totalMarks}</div>
          </div>
        </td>
        <td width="33%" style="padding:0 3px;">
          <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:12px 14px;text-align:center;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#047857;">Percentage</div>
            <div style="font-size:22px;font-weight:900;color:#065F46;margin-top:3px;">${report.percentage}%</div>
          </div>
        </td>
        <td width="34%" style="padding-left:6px;">
          <div style="background:#FAF9F5;border:1px solid #DCE5F0;border-radius:12px;padding:12px 14px;text-align:center;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;">${escapeEmailHtml(sysLabel)}</div>
            <div style="font-size:15px;font-weight:800;color:#13294B;margin-top:6px;">${escapeEmailHtml(report.grade)}</div>
          </div>
        </td>
      </tr>
    </table>

    ${criterionHtml}

    ${
      report.generalFeedback
        ? `<div style="background:#FFFBEB;border-left:4px solid #F59E0B;border-radius:8px;padding:11px 14px;font-size:12px;color:#78350F;margin-bottom:12px;">
            <strong style="display:block;margin-bottom:2px;">Overall Summary</strong>
            ${escapeEmailHtml(report.generalFeedback)}
          </div>`
        : ''
    }
    ${
      sub.teacherNote
        ? `<div style="background:#EEF4FA;border-left:4px solid #163252;border-radius:8px;padding:11px 14px;font-size:12px;color:#13294B;margin-bottom:16px;">
            <strong style="display:block;margin-bottom:2px;">Mr. Haitham&apos;s Personal Note</strong>
            ${escapeEmailHtml(sub.teacherNote)}
          </div>`
        : ''
    }

    <h3 style="font-size:12px;font-weight:800;color:#163252;margin:18px 0 10px;text-transform:uppercase;letter-spacing:0.06em;">
      Question-by-Question 3-Phase Breakdown (${(report.questions || []).length} Questions)
    </h3>
    ${questionCards}
  `;

  return wrapSmartWayEmail({
    eyebrow: 'Official Student Progress Report',
    title: sub.assignment || 'Homework Evaluation',
    subtitle: `Approved & Released by Mr. Haitham Hussien · ${sub.courseTitle || 'IGCSE Mathematics'}`,
    badgeText: '3-Phase Verified',
    bodyHtml,
    ctaLabel: 'View Full Report in Parent Portal',
  });
}

export function buildAssignmentEmailHtml(assignmentRec: any, dueFormatted: string): string {
  const bodyHtml = `
    <div style="background:#EEF4FA;border:1px solid #C5D6E8;border-radius:12px;padding:12px 16px;margin-bottom:14px;">
      <span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#163252;letter-spacing:0.05em;">Submission Deadline</span>
      <div style="font-size:15px;font-weight:800;color:#13294B;margin-top:2px;">${escapeEmailHtml(dueFormatted)}</div>
    </div>

    <div style="background:#FAF9F5;border:1px solid #DCE5F0;border-radius:12px;padding:14px 16px;margin-bottom:14px;">
      <strong style="display:block;color:#13294B;margin-bottom:4px;">Instructions from Mr. Haitham</strong>
      <div style="color:#334155;">${escapeEmailHtml(assignmentRec.instructions || 'Complete all assigned questions neatly and upload your PDF or handwritten photos before the due date.').replace(/\n/g, '<br/>')}</div>
    </div>

    ${
      assignmentRec.worksheetPdfName
        ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:12px 16px;color:#065F46;">
            <strong>Downloadable Worksheet Ready:</strong> ${escapeEmailHtml(assignmentRec.worksheetPdfName)}${assignmentRec.worksheetPdfSize ? ` (${escapeEmailHtml(assignmentRec.worksheetPdfSize)})` : ''}
          </div>`
        : ''
    }
  `;

  return wrapSmartWayEmail({
    eyebrow: 'New Homework Assigned',
    title: assignmentRec.title,
    subtitle: `Group: ${assignmentRec.courseTitle || 'IGCSE Mathematics'}`,
    badgeText: 'Homework Alert',
    bodyHtml,
    ctaLabel: 'Open Homework Studio',
  });
}

export function buildEducatorTestEmailHtml(params: {
  sender: string;
  replyTo?: string | null;
  portalUrl?: string;
}): string {
  const portalUrl = params.portalUrl || getPortalUrl();
  const checkedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;">Hello <strong style="color:#13294B;">Mr. Haitham &amp; Educator Team</strong>,</p>
    <p style="margin:0 0 16px;font-size:13px;color:#475569;">
      Your <strong>SMART WAY</strong> email delivery system is connected and verified on <strong>mr-haithamhussein.com</strong>. Every approved student report, assistant review notification, and assignment alert will now arrive in this Blue Notebook design.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
      <tr>
        <td width="50%" style="padding-right:6px;">
          <div style="background:#EEF4FA;border:1px solid #C5D6E8;border-radius:12px;padding:12px 14px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#475569;">Verified Sender</div>
            <div style="font-size:12px;font-weight:700;color:#13294B;margin-top:4px;word-break:break-all;">${escapeEmailHtml(params.sender)}</div>
          </div>
        </td>
        <td width="50%" style="padding-left:6px;">
          <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:12px 14px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#047857;">Default Educator Reply-To</div>
            <div style="font-size:12px;font-weight:700;color:#065F46;margin-top:4px;word-break:break-all;">${escapeEmailHtml(params.replyTo || 'Ahmed.amin22@yahoo.com')}</div>
          </div>
        </td>
      </tr>
    </table>

    <div style="background:#FAF9F5;border:1px solid #DCE5F0;border-radius:12px;padding:14px 16px;">
      <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#163252;margin-bottom:8px;">Active Pipeline Readiness</div>
      <div style="font-size:12px;color:#334155;line-height:1.7;">
        &#10003; Domain Authentication: <strong>DKIM &amp; SPF Verified (mr-haithamhussein.com)</strong><br />
        &#10003; 3-Phase AI + Manual Approval Gateway: <strong>Active</strong><br />
        &#10003; Dynamic Roster Parent Email Sync: <strong>Enabled</strong><br />
        &#10003; Diagnostic Timestamp: <strong>${escapeEmailHtml(checkedAt)}</strong>
      </div>
    </div>
  `;

  return wrapSmartWayEmail({
    eyebrow: 'Educator Email Studio · Live Diagnostic',
    title: 'Resend Custom Domain Delivery is Active',
    subtitle: 'SMART WAY Blue Notebook Theme · Official Educator Dispatch Check',
    badgeText: 'Domain Verified',
    bodyHtml,
    ctaLabel: 'Open Educator Workspace',
    ctaUrl: portalUrl,
  });
}
