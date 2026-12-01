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

    // 7. Per-folder video link creation, visibility toggle, and cleanup
    const vidAdd = await req('/api/courses/year-9/videos', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Straight Line Graphs — Unit 1 Folder Lesson',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        duration: '18:00',
        majorFolderId: 'mf-1',
        subFolderId: 'sf-2',
        hiddenForStudents: true,
      }),
    });
    assert.equal(vidAdd.status, 200);
    assert.equal(vidAdd.json?.video?.majorFolderId, 'mf-1');
    assert.equal(vidAdd.json?.video?.subFolderId, 'sf-2');
    assert.equal(vidAdd.json?.video?.hiddenForStudents, true);

    const vidToggle = await req(`/api/courses/year-9/videos/${vidAdd.json.video.id}`, {
      method: 'PATCH',
      headers: edHeaders,
      body: JSON.stringify({ hiddenForStudents: false }),
    });
    assert.equal(vidToggle.status, 200);
    assert.equal(vidToggle.json?.video?.hiddenForStudents, false);

    const vidDel = await req(`/api/courses/year-9/videos/${vidAdd.json.video.id}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(vidDel.status, 200);

    // 7. Student registration -> blocked 403 while pending -> educator approval -> 200 login
    const testUsername = `test.reg.${Date.now()}`;
    const regRes = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Reg Test Student',
        username: testUsername,
        password: 'password123',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        grade: 'Year 7',
      }),
    });
    assert.equal(regRes.status, 200);
    const regStudentId = regRes.json?.student?.id;
    assert.ok(regStudentId);
    assert.equal(regRes.json?.student?.status, 'pending');

    const pendingLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: testUsername, password: 'password123' }),
    });
    assert.equal(pendingLogin.status, 403);

    const approveRes = await req(`/api/directory/users/${regStudentId}/approve`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ courseId: 'year-7', courseTitle: 'Year 7' }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json?.user?.status, 'active');

    const approvedLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: testUsername, password: 'password123' }),
    });
    assert.equal(approvedLogin.status, 200);
    assert.ok(approvedLogin.json?.portalToken);

    const studentHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${approvedLogin.json.portalToken}`,
    };

    // 8. Lessons CRUD & student role sanitization (model answers stripped for students)
    const lessonCreate = await req('/api/lessons', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        name: 'Linear Graphs Lesson',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        deadline: '2026-12-20',
        quizTitle: 'Gradient Quiz',
        quizMaxMarks: 15,
        quizModelAnswer: 'SECRET_QUIZ_KEY',
        homeworkTitle: 'Graphing Sheet',
        homeworkMaxMarks: 25,
        homeworkModelAnswer: 'SECRET_HW_KEY',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        extraSheetsTitle: 'Extra Pack',
        extraSheetsModelAnswer: 'SECRET_EXTRA_KEY',
      }),
    });
    assert.equal(lessonCreate.status, 200);
    const lessonId = lessonCreate.json?.lesson?.id;
    assert.ok(lessonId);

    const lessonsAsStudent = await req('/api/lessons?courseId=year-7', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(lessonsAsStudent.status, 200);
    const studentLesson = lessonsAsStudent.json?.lessons?.find((l: any) => l.id === lessonId);
    assert.ok(studentLesson);
    assert.equal(studentLesson.quizModelAnswer, undefined);
    assert.equal(studentLesson.homeworkModelAnswer, undefined);

    const lessonEdit = await req(`/api/lessons/${lessonId}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ name: 'Linear Graphs Lesson (Updated)', quizMaxMarks: 20 }),
    });
    assert.equal(lessonEdit.status, 200);
    assert.equal(lessonEdit.json?.lesson?.name, 'Linear Graphs Lesson (Updated)');

    const lessonDel = await req(`/api/lessons/${lessonId}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(lessonDel.status, 200);

    // 9. Monthly Exams, Revisions, Past Papers & Assistants Tracker
    const mExamCreate = await req('/api/monthly-exams', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'December Assessment',
        courseId: 'year-6-checkpoint',
        courseTitle: 'Year 6 Checkpoint',
        maxMarks: 50,
        modelAnswerText: '1) 42',
      }),
    });
    assert.equal(mExamCreate.status, 200);
    const examId = mExamCreate.json?.exam?.id;
    assert.ok(examId);

    const mExamScore = await req(`/api/monthly-exams/${examId}/scores`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        studentName: 'Reg Test Student',
        earnedMarks: 46,
        note: 'Strong working',
      }),
    });
    assert.equal(mExamScore.status, 200);
    assert.equal(mExamScore.json?.exam?.scores?.[0]?.earnedMarks, 46);

    const mExamEdit = await req(`/api/monthly-exams/${examId}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ title: 'December Assessment (Edited)' }),
    });
    assert.equal(mExamEdit.status, 200);
    assert.equal(mExamEdit.json?.exam?.title, 'December Assessment (Edited)');

    const mExamDel = await req(`/api/monthly-exams/${examId}`, { method: 'DELETE', headers: edHeaders });
    assert.equal(mExamDel.status, 200);

    const revCreate = await req('/api/revisions', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Fractions Revision',
        courseId: 'year-6-checkpoint',
        courseTitle: 'Year 6 Checkpoint',
        topic: 'Fractions & Percentages',
      }),
    });
    assert.equal(revCreate.status, 200);
    const revId = revCreate.json?.revision?.id;
    const revEdit = await req(`/api/revisions/${revId}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ topic: 'Fractions, Ratios & Percentages' }),
    });
    assert.equal(revEdit.status, 200);
    const revDel = await req(`/api/revisions/${revId}`, { method: 'DELETE', headers: edHeaders });
    assert.equal(revDel.status, 200);

    const ppCreate = await req('/api/past-papers', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Oct/Nov 2025 Paper 2',
        board: 'Cambridge',
        paperCode: '0580/22',
        sessionYear: 'Oct/Nov 2025',
        courseId: 'year-9',
        courseTitle: 'Year 9',
      }),
    });
    assert.equal(ppCreate.status, 200);
    const ppId = ppCreate.json?.pastPaper?.id;
    const ppEdit = await req(`/api/past-papers/${ppId}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ paperCode: '0580/42' }),
    });
    assert.equal(ppEdit.status, 200);
    const ppDel = await req(`/api/past-papers/${ppId}`, { method: 'DELETE', headers: edHeaders });
    assert.equal(ppDel.status, 200);

    const activityRes = await req('/api/assistants/activity', { method: 'GET', headers: edHeaders });
    assert.equal(activityRes.status, 200);
    assert.ok(Array.isArray(activityRes.json?.logs));
    assert.ok(activityRes.json.logs.length > 0);

    // Cleanup registered test student
    const cleanupUser = await req(`/api/directory/users/${regStudentId}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(cleanupUser.status, 200);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});
