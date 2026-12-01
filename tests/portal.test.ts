import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  roundMarksHalf,
  computeGradeForSystem,
  recalculateReportTotals,
} from '../src/utils/gradingRules';
import { sanitizeSafeHref } from '../src/utils/portalAuth';

// Prevent server.ts auto-listen during test import
process.env.NETLIFY = '1';

const { app } = await import('../server');

test('gradingRules: roundMarksHalf avoids floating-point drift', () => {
  assert.equal(roundMarksHalf(0.1 + 0.2), 0.5);
  assert.equal(roundMarksHalf(2.26), 2.5);
  assert.equal(roundMarksHalf(2.24), 2);
  assert.equal(roundMarksHalf(Number.NaN), 0);
});

test('gradingRules: computeGradeForSystem covers Edexcel, IB, and Marks scales accurately', () => {
  assert.match(computeGradeForSystem(92, 46, 50, 'edexcel').grade, /^A\*/);
  assert.match(computeGradeForSystem(72, 36, 50, 'edexcel').grade, /^B /);
  assert.match(computeGradeForSystem(40, 20, 50, 'edexcel').grade, /^U /);
  assert.match(computeGradeForSystem(88, 44, 50, 'ib').grade, /^Band 7/);
  assert.match(computeGradeForSystem(50, 25, 50, 'ib').grade, /^Band 4/);
  assert.equal(computeGradeForSystem(80, 40, 50, 'marks').grade, '40 / 50 Marks (80%)');
});

test('gradingRules: recalculateReportTotals clamps marks and sets statuses', () => {
  const report = recalculateReportTotals({
    gradingSystem: 'edexcel',
    questions: [
      {
        questionNumber: 1,
        paperRef: 'Test Paper',
        markSchemeRef: 'Test Key',
        prompt: 'Solve 2x = 6',
        maxMarks: 2,
        earnedMarks: 5, // over max -> clamped to 2
        studentWorkingFound: 'x = 3',
        modelSolution: 'x = 3',
        status: 'incorrect',
        teacherFeedback: '',
      },
      {
        questionNumber: 2,
        paperRef: 'Test Paper',
        markSchemeRef: 'Test Key',
        prompt: 'Expand (x+1)^2',
        maxMarks: 3,
        earnedMarks: 1.5,
        studentWorkingFound: 'x^2 + 1',
        modelSolution: 'x^2 + 2x + 1',
        status: 'incorrect',
        teacherFeedback: '',
      },
    ],
  });
  assert.equal(report.totalMarks, 5);
  assert.equal(report.earnedMarks, 3.5);
  assert.equal(report.percentage, 70);
  assert.equal(report.questions?.[0].status, 'correct');
  assert.equal(report.questions?.[1].status, 'partial');
});

test('portalAuth: sanitizeSafeHref blocks javascript/data XSS URLs', () => {
  assert.equal(sanitizeSafeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeHref('#'), null);
  assert.equal(sanitizeSafeHref('/api/course-materials/file/hw.pdf'), '/api/course-materials/file/hw.pdf');
  assert.equal(sanitizeSafeHref('https://example.com/sheet.pdf'), 'https://example.com/sheet.pdf');
});

test('HTTP API: auth guards, RBAC isolation, upload validation, and Idempotency-Key', async () => {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const base = `http://127.0.0.1:${address.port}`;

  const req = async (urlPath: string, opts: RequestInit = {}) => {
    const res = await fetch(`${base}${urlPath}`, opts);
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-json response
    }
    return { status: res.status, headers: res.headers, json, text };
  };

  try {
    // 1. Unauthenticated IDOR endpoints must reject with 401
    for (const p of ['/api/submissions', '/api/enrollments?studentId=501', '/api/outbox?studentId=501', '/api/stats']) {
      const r = await req(p);
      assert.equal(r.status, 401, `Expected 401 on unauthenticated ${p}`);
    }

    // 2. Teacher sign-in returns both portalToken and educatorToken
    const login = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: 'teacher', password: 'haitham2024' }),
    });
    assert.equal(login.status, 200);
    assert.ok(login.json?.portalToken);
    assert.ok(login.json?.educatorToken);

    const edHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.json.portalToken}`,
      'X-Educator-Token': String(login.json.educatorToken),
    };

    // 3. Safe solver rejects code injection and evaluates BIDMAS accurately
    const mathOk = await req('/api/solver/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expression: '3 + 4 * 2^2' }),
    });
    assert.equal(mathOk.status, 200);
    assert.equal(mathOk.json?.result, 19);

    const mathBad = await req('/api/solver/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expression: 'global.process.exit(1)' }),
    });
    assert.equal(mathBad.status, 400);

    // 4. Upload validation rejects HTML & invalid magic bytes
    const htmlUpload = await req('/api/courses/year-9/materials', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Invalid HTML',
        fileName: 'bad.html',
        fileBase64: Buffer.from('<h1>x</h1>').toString('base64'),
      }),
    });
    assert.equal(htmlUpload.status, 400);

    const fakePdfUpload = await req('/api/courses/year-9/materials', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Fake PDF',
        fileName: 'fake.pdf',
        fileBase64: Buffer.from('plain text masquerading as pdf').toString('base64'),
      }),
    });
    assert.equal(fakePdfUpload.status, 400);

    // 5. Idempotency-Key prevents duplicate homework submissions
    const idemKey = `test_idem_${Date.now()}`;
    const subPayload = {
      studentId: 999999,
      studentName: 'Test Student',
      courseId: 'year-9',
      assignment: 'Idempotency Verification Sheet',
      submissionText: '2x + 4 = 10 => x = 3',
    };
    const sub1 = await req('/api/submissions', {
      method: 'POST',
      headers: { ...edHeaders, 'Idempotency-Key': idemKey },
      body: JSON.stringify(subPayload),
    });
    const sub2 = await req('/api/submissions', {
      method: 'POST',
      headers: { ...edHeaders, 'Idempotency-Key': idemKey },
      body: JSON.stringify(subPayload),
    });
    assert.equal(sub1.status, 200);
    assert.equal(sub2.status, 200);
    assert.equal(sub1.json.submission.id, sub2.json.submission.id);

    // Cleanup synthetic submission
    const delRes = await req(`/api/submissions/${sub1.json.submission.id}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(delRes.status, 200);

    // 6. Multi-page PDF integrity: 7-page submission retains all 7 pages; mismatched 5/7 rejects
    const makeFakeJpeg = (label: number) => ({
      pageNumber: label,
      sourcePageNumber: label,
      tilePosition: 'full',
      pageFormat: 'A4',
      mimeType: 'image/jpeg',
      dataUrl: `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, label, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64')}`,
    });

    const partial7of5 = await req('/api/submissions', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        studentId: 999999,
        studentName: 'Test Student',
        courseId: 'year-9',
        assignment: '7 Page Integrity Check',
        fileName: 'homework_7pages.pdf',
        totalPdfPages: 7,
        pageImages: [1, 2, 3, 4, 5].map(makeFakeJpeg),
      }),
    });
    assert.equal(partial7of5.status, 400);
    assert.match(partial7of5.json?.error || '', /5 of 7 PDF pages/);

    const full7 = await req('/api/submissions', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        studentId: 999999,
        studentName: 'Test Student',
        courseId: 'year-9',
        assignment: '7 Page Full Submission',
        fileName: 'homework_7pages.pdf',
        totalPdfPages: 7,
        pageImages: [1, 2, 3, 4, 5, 6, 7].map(makeFakeJpeg),
      }),
    });
    assert.equal(full7.status, 200);
    assert.equal(full7.json?.submission?.pageCount, 7);

    const detail7 = await req(`/api/submissions/${full7.json.submission.id}`, {
      headers: edHeaders,
    });
    assert.equal(detail7.status, 200);
    assert.equal(detail7.json?.submission?.pageImages?.length, 7);

    await req(`/api/submissions/${full7.json.submission.id}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});
