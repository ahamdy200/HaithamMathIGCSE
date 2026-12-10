import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  roundMarksHalf,
  computeGradeForSystem,
  recalculateReportTotals,
} from '../src/utils/gradingRules';
import { sanitizeSafeHref } from '../src/utils/portalAuth';
import {
  getResendConfig,
  isPlaceholderEmail,
  notifyStudentHomeworkGraded,
} from '../server/notifyStudentHomeworkGraded';
import {
  loadSubmissionMedia,
  saveSubmissionMedia,
  deleteSubmissionMedia,
} from '../server/mediaStorage';

// Prevent server.ts auto-listen during test import & isolate test persistence from workspace data/
process.env.NETLIFY = '1';
const isolatedTestDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'igcse-portal-test-'));
process.env.PORTAL_DATA_DIR = isolatedTestDataDir;

test.after(() => {
  try {
    fs.rmSync(isolatedTestDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
});

process.env.GEMINI_API_KEY = 'test-key';
const realFetch = globalThis.fetch;
test.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  return Response.json(
    { error: { message: 'Automated marking is unavailable in this test' } },
    { status: 400 },
  );
});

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

    // 7. Student registration -> mandatory parent email & phone -> blocked 403 while pending -> educator approval -> 200 login
    const missingContactRes = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Missing Contact Student',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        grade: 'Year 7',
      }),
    });
    assert.equal(missingContactRes.status, 400);

    const testUsername = `test.reg.${Date.now()}`;
    const regRes = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Reg Test Student',
        username: testUsername,
        password: 'password123',
        email: 'parent.reg.test@example.com',
        phone: '+201001234567',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        grade: 'Year 7',
      }),
    });
    assert.equal(regRes.status, 200);
    const regStudentId = regRes.json?.student?.id;
    assert.ok(regStudentId);
    assert.equal(regRes.json?.student?.status, 'pending');

    // Also verify registration without username/password auto-generates credentials
    const autoCredRes = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Auto Cred Student',
        email: 'parent.auto@example.com',
        phone: '+201009998877',
        courseId: 'year-9',
        courseTitle: 'Year 9',
        grade: 'Year 9',
      }),
    });
    assert.equal(autoCredRes.status, 200);
    assert.ok(autoCredRes.json?.student?.username);
    const autoCredId = autoCredRes.json?.student?.id;
    await req(`/api/directory/users/${autoCredId}`, { method: 'DELETE', headers: edHeaders });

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

    // 8. Lessons upload, CRUD & student role sanitization (model answers & key URLs stripped/protected)
    const samplePdfB64 = Buffer.from('%PDF-1.4\n%test\n%%EOF').toString('base64');
    const quizUpload = await req('/api/lessons/upload', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        fileName: 'quiz_sheet.pdf',
        fileBase64: `data:application/pdf;base64,${samplePdfB64}`,
        isModelAnswer: false,
      }),
    });
    assert.equal(quizUpload.status, 200);
    assert.ok(String(quizUpload.json?.url || '').startsWith('/api/course-materials/file/lesson_file_'));

    const keyUpload = await req('/api/lessons/upload', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        fileName: 'quiz_key.pdf',
        fileBase64: `data:application/pdf;base64,${samplePdfB64}`,
        isModelAnswer: true,
      }),
    });
    assert.equal(keyUpload.status, 200);
    assert.ok(String(keyUpload.json?.url || '').startsWith('/api/course-materials/file/lesson_key_'));

    const keyAsStudent = await req(String(keyUpload.json.url), {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(keyAsStudent.status, 403);

    const keyAsTeacher = await req(String(keyUpload.json.url), {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(keyAsTeacher.status, 200);

    const lessonCreate = await req('/api/lessons', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        name: 'Linear Graphs Lesson',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        deadline: '2026-12-20T18:30',
        quizTitle: 'Gradient Quiz',
        quizMaxMarks: 15,
        quizFileUrl: quizUpload.json.url,
        quizFileName: 'quiz_sheet.pdf',
        quizModelAnswer: 'SECRET_QUIZ_KEY',
        quizModelAnswerUrl: keyUpload.json.url,
        quizModelAnswerFileName: 'quiz_key.pdf',
        homeworkTitle: 'Graphing Sheet',
        homeworkMaxMarks: 25,
        homeworkFileUrl: 'https://example.com/hw.pdf',
        homeworkModelAnswer: 'SECRET_HW_KEY',
        homeworkModelAnswerUrl: keyUpload.json.url,
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        extraSheetsTitle: 'Extra Pack',
        extraSheetsUrl: quizUpload.json.url,
        extraSheetsModelAnswer: 'SECRET_EXTRA_KEY',
        extraSheetsModelAnswerUrl: keyUpload.json.url,
      }),
    });
    assert.equal(lessonCreate.status, 200);
    const lessonId = lessonCreate.json?.lesson?.id;
    assert.ok(lessonId);
    // Lesson with HW + Quiz + Video/Extra Sheets creates 3 separate targeted notifications
    const createdLessonNotifs = lessonCreate.json?.notificationsCreated || [];
    assert.equal(createdLessonNotifs.length, 3);
    const hwNotif = createdLessonNotifs.find((n: any) => n.type === 'homework');
    const quizNotif = createdLessonNotifs.find((n: any) => n.type === 'quiz');
    const matNotif = createdLessonNotifs.find((n: any) => n.type === 'lesson');
    assert.equal(hwNotif?.targetView, 'homework-studio');
    assert.equal(quizNotif?.targetView, 'course');
    assert.equal(quizNotif?.targetTab, 'quizzes');
    assert.equal(matNotif?.targetView, 'course');
    assert.equal(matNotif?.targetTab, 'materials');

    // Verify HW synced to /api/assignments and Quiz synced to /api/quizzes
    const syncedHwRes = await req('/api/assignments?courseId=year-7', { method: 'GET', headers: studentHeaders });
    assert.equal(syncedHwRes.status, 200);
    assert.ok((syncedHwRes.json?.assignments || []).some((a: any) => a.lessonId === lessonId));

    const syncedQuizRes = await req('/api/quizzes?courseId=year-7', { method: 'GET', headers: studentHeaders });
    assert.equal(syncedQuizRes.status, 200);
    assert.ok((syncedQuizRes.json?.quizzes || []).some((q: any) => q.lessonId === lessonId));

    // HW-only lesson should emit ONLY 1 homework notification (no quiz or generic lesson alert)
    const hwOnlyLesson = await req('/api/lessons', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        name: 'Homework-Only Algebra Lesson',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        homeworkTitle: 'Algebra Sheet 1',
        homeworkMaxMarks: 20,
        quizMaxMarks: 10, // default marks with no quiz title/prompt/file must NOT trigger quiz alert
      }),
    });
    assert.equal(hwOnlyLesson.status, 200);
    assert.equal(hwOnlyLesson.json?.notificationsCreated?.length, 1);
    assert.equal(hwOnlyLesson.json?.notificationsCreated?.[0]?.type, 'homework');
    const hwOnlyId = hwOnlyLesson.json?.lesson?.id;

    // Adding ONLY a quiz to that lesson later emits ONLY 1 quiz notification (does not re-notify HW)
    const addQuizLater = await req(`/api/lessons/${hwOnlyId}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({
        quizTitle: 'Algebra Mini Quiz',
        quizPrompt: 'Solve 3x + 5 = 20',
        quizMaxMarks: 10,
      }),
    });
    assert.equal(addQuizLater.status, 200);
    assert.equal(addQuizLater.json?.notificationsCreated?.length, 1);
    assert.equal(addQuizLater.json?.notificationsCreated?.[0]?.type, 'quiz');
    await req(`/api/lessons/${hwOnlyId}`, { method: 'DELETE', headers: edHeaders });

    const lessonsAsStudent = await req('/api/lessons?courseId=year-7', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(lessonsAsStudent.status, 200);
    const studentLesson = lessonsAsStudent.json?.lessons?.find((l: any) => l.id === lessonId);
    assert.ok(studentLesson);
    assert.equal(studentLesson.quizFileUrl, quizUpload.json.url);
    assert.equal(studentLesson.homeworkFileUrl, 'https://example.com/hw.pdf');
    assert.equal(studentLesson.quizModelAnswer, undefined);
    assert.equal(studentLesson.quizModelAnswerUrl, undefined);
    assert.equal(studentLesson.homeworkModelAnswer, undefined);
    assert.equal(studentLesson.homeworkModelAnswerUrl, undefined);
    assert.equal(studentLesson.extraSheetsModelAnswerUrl, undefined);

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
        examFileUrl: quizUpload.json.url,
        examFileName: 'exam.pdf',
        modelAnswerUrl: keyUpload.json.url,
        modelAnswerFileName: 'exam_key.pdf',
        modelAnswerText: '1) 42',
      }),
    });
    assert.equal(mExamCreate.status, 200);
    const examId = mExamCreate.json?.exam?.id;
    assert.ok(examId);

    const mExamsAsStudent = await req('/api/monthly-exams?courseId=year-6-checkpoint', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(mExamsAsStudent.status, 200);
    const studentExam = mExamsAsStudent.json?.exams?.find((e: any) => e.id === examId);
    assert.ok(studentExam);
    assert.equal(studentExam.modelAnswerUrl, undefined);
    assert.equal(studentExam.modelAnswerText, undefined);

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

    const studentReportRes = await req(`/api/reports/student/${regStudentId}`, {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(studentReportRes.status, 200);
    assert.equal(studentReportRes.json?.monthlyExams?.length, 1);
    assert.equal(studentReportRes.json?.summary?.monthlyExamAvg, 92);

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
        resourceUrl: quizUpload.json.url,
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        modelAnswerUrl: keyUpload.json.url,
        modelAnswerText: 'REV_KEY',
      }),
    });
    assert.equal(revCreate.status, 200);
    const revId = revCreate.json?.revision?.id;
    const revAsStudent = await req('/api/revisions?courseId=year-6-checkpoint', {
      method: 'GET',
      headers: studentHeaders,
    });
    const studentRev = revAsStudent.json?.revisions?.find((r: any) => r.id === revId);
    assert.ok(studentRev);
    assert.equal(studentRev.modelAnswerUrl, undefined);
    assert.equal(studentRev.modelAnswerText, undefined);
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
        questionPaperUrl: quizUpload.json.url,
        markSchemeUrl: quizUpload.json.url,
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

    // 9b. Verify notifications for Monthly Exam, Revision, Past Paper & Student Report reach approved Year 7 student
    const y7Exam = await req('/api/monthly-exams', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ title: 'Y7 Term Exam', courseId: 'year-7', courseTitle: 'Year 7', maxMarks: 40 }),
    });
    assert.equal(y7Exam.status, 200);
    assert.equal(y7Exam.json?.notification?.type, 'monthly_exam');
    const y7Rev = await req('/api/revisions', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ title: 'Y7 Revision Pack', courseId: 'year-7', courseTitle: 'Year 7', topic: 'Algebra' }),
    });
    assert.equal(y7Rev.status, 200);
    assert.equal(y7Rev.json?.notification?.type, 'revision');
    const y7Pp = await req('/api/past-papers', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ title: 'Y7 Checkpoint Paper', board: 'Cambridge', courseId: 'year-7', courseTitle: 'Year 7' }),
    });
    assert.equal(y7Pp.status, 200);
    assert.equal(y7Pp.json?.notification?.type, 'past_paper');

    const reportNotifyRes = await req(`/api/reports/student/${regStudentId}/notify`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ studentName: 'Reg Test Student', note: 'Great progress!' }),
    });
    assert.equal(reportNotifyRes.status, 200);
    assert.equal(reportNotifyRes.json?.notification?.type, 'report');
    assert.equal(reportNotifyRes.json?.notification?.targetView, 'progress');

    // Fetch notifications as student WITHOUT passing courseId -> backend resolves from approved enrollment
    const stuNotifsRes = await req('/api/notifications', { method: 'GET', headers: studentHeaders });
    assert.equal(stuNotifsRes.status, 200);
    const stuNotifTypes = new Set((stuNotifsRes.json?.notifications || []).map((n: any) => n.type));
    assert.ok(stuNotifTypes.has('homework'));
    assert.ok(stuNotifTypes.has('quiz'));
    assert.ok(stuNotifTypes.has('lesson'));
    assert.ok(stuNotifTypes.has('monthly_exam'));
    assert.ok(stuNotifTypes.has('revision'));
    assert.ok(stuNotifTypes.has('past_paper'));
    assert.ok(stuNotifTypes.has('report'));

    await req(`/api/monthly-exams/${y7Exam.json.exam.id}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/revisions/${y7Rev.json.revision.id}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/past-papers/${y7Pp.json.pastPaper.id}`, { method: 'DELETE', headers: edHeaders });

    // 9c. Google Classroom Overview, Draft Homework -> Assign, Quick-Grade Draft -> Return All & Gradebook
    const gcDraftRes = await req('/api/assignments', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        courseId: 'year-7',
        courseTitle: 'Year 7',
        title: 'GC Draft Homework',
        instructions: 'Solve all 4 quadratic equations.',
        maxMarks: 20,
        status: 'draft',
      }),
    });
    assert.equal(gcDraftRes.status, 200);
    const gcHwId = gcDraftRes.json?.assignment?.id;
    assert.ok(gcHwId);
    assert.equal(gcDraftRes.json?.notification, null);

    // Draft homework is hidden from student
    const stuAssignmentsWithDraft = await req('/api/assignments?courseId=year-7', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(
      (stuAssignmentsWithDraft.json?.assignments || []).some((a: any) => a.id === gcHwId),
      false
    );

    // Publish draft -> notifies students & appears in Classroom Overview
    const gcPubRes = await req(`/api/assignments/${gcHwId}`, {
      method: 'PATCH',
      headers: edHeaders,
      body: JSON.stringify({ status: 'published' }),
    });
    assert.equal(gcPubRes.status, 200);
    assert.equal(gcPubRes.json?.notification?.type, 'homework');

    // Quick-grade as Draft Mark -> Return All -> verify Gradebook reflects returned mark
    const gcQuickDraft = await req(`/api/assignments/${gcHwId}/quick-grade`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        studentName: 'Reg Test Student',
        earnedMarks: 18,
        maxMarks: 20,
        teacherNote: 'Excellent method',
        action: 'save_draft',
      }),
    });
    assert.equal(gcQuickDraft.status, 200);

    const overviewDraft = await req('/api/courses/year-7/classroom-overview', {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(overviewDraft.status, 200);
    const draftHwOverview = (overviewDraft.json?.items || []).find((i: any) => i.id === gcHwId);
    assert.ok(draftHwOverview);
    assert.equal(draftHwOverview.counts?.draftGraded, 1);

    const gcReturnAll = await req(`/api/assignments/${gcHwId}/return-all`, {
      method: 'POST',
      headers: edHeaders,
    });
    assert.equal(gcReturnAll.status, 200);
    assert.equal(gcReturnAll.json?.returnedCount, 1);

    const overviewReturned = await req('/api/courses/year-7/classroom-overview', {
      method: 'GET',
      headers: edHeaders,
    });
    const returnedRow = (overviewReturned.json?.gradebook?.rows || []).find(
      (r: any) => r.studentId === regStudentId
    );
    assert.ok(returnedRow);
    assert.equal(returnedRow.cells?.[gcHwId]?.earnedMarks, 18);
    assert.equal(returnedRow.cells?.[gcHwId]?.state, 'returned');

    // Direct video & material send with individual due dates emit notifications cleanly
    const directVidRes = await req('/api/courses/year-7/videos', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Direct Quadratics Video',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        dueDate: '2026-12-25T18:00',
        hiddenForStudents: false,
      }),
    });
    assert.equal(directVidRes.status, 200);
    assert.equal(directVidRes.json?.video?.dueDate, '2026-12-25T18:00');
    assert.equal(directVidRes.json?.notification?.type, 'lesson');

    const directMatRes = await req('/api/courses/year-7/materials', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        title: 'Direct Extra Practice Sheet',
        url: quizUpload.json.url,
        dueDate: '2026-12-26T20:00',
        hiddenForStudents: false,
      }),
    });
    assert.equal(directMatRes.status, 200);
    assert.equal(directMatRes.json?.material?.dueDate, '2026-12-26T20:00');
    assert.equal(directMatRes.json?.notification?.type, 'lesson');

    await req(`/api/courses/year-7/videos/${directVidRes.json.video.id}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/courses/year-7/materials/${directMatRes.json.material.id}`, { method: 'DELETE', headers: edHeaders });

    await req(`/api/assignments/${gcHwId}`, { method: 'DELETE', headers: edHeaders });

    const activityRes = await req('/api/assistants/activity', { method: 'GET', headers: edHeaders });
    assert.equal(activityRes.status, 200);
    assert.ok(Array.isArray(activityRes.json?.logs));
    assert.ok(activityRes.json.logs.length > 0);
    assert.ok(Array.isArray(activityRes.json?.summaries));
    assert.ok(activityRes.json.summaries.length > 0);

    // 10. Separate Teacher vs Assistant Login + Strict Assistant RBAC + Homework Grading Workflow
    const wrongTabAssistantOnTeacher = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: 'Mr.HaithamHusseinig',
        username: 'assistant',
        password: process.env.ASSISTANT_PASSWORD || 'assistant2024',
        portalMode: 'teacher',
      }),
    });
    assert.equal(wrongTabAssistantOnTeacher.status, 403);

    const wrongTabTeacherOnAssistant = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: 'Mr.HaithamHusseinig',
        username: 'teacher',
        password: process.env.TEACHER_PASSWORD || 'haitham2024',
        portalMode: 'assistant',
      }),
    });
    assert.equal(wrongTabTeacherOnAssistant.status, 403);

    const assistantLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: 'Mr.HaithamHusseinig',
        username: 'assistant',
        password: process.env.ASSISTANT_PASSWORD || 'assistant2024',
        portalMode: 'assistant',
      }),
    });
    assert.equal(assistantLogin.status, 200);
    assert.equal(assistantLogin.json?.user?.isAssistant, true);
    const taHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${assistantLogin.json.portalToken}`,
      'X-Educator-Token': String(assistantLogin.json.educatorToken),
    };

    // Assistant is strictly blocked (403) from lead-teacher-only endpoints
    for (const blocked of [
      { path: '/api/assistants/activity', method: 'GET' },
      { path: '/api/directory/users', method: 'GET' },
      { path: `/api/reports/student/${regStudentId}`, method: 'GET' },
      { path: '/api/lessons', method: 'POST', body: JSON.stringify({ name: 'X', courseId: 'year-7' }) },
    ]) {
      const blockedRes = await req(blocked.path, {
        method: blocked.method,
        headers: taHeaders,
        body: blocked.body,
      });
      assert.equal(blockedRes.status, 403, `Expected 403 for assistant on ${blocked.method} ${blocked.path}`);
    }

    const taLesson = await req('/api/lessons', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        name: 'Simultaneous Equations HW',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        homeworkTitle: 'Simultaneous Equations HW',
        homeworkMaxMarks: 10,
        homeworkModelAnswer: 'Q1: x=4, y=2. Q2: x=-1, y=5.',
        homeworkModelAnswerUrl: keyUpload.json.url,
        homeworkModelAnswerFileName: 'sim_eq_key.pdf',
      }),
    });
    assert.equal(taLesson.status, 200);
    const taLessonId = taLesson.json?.lesson?.id;

    const hwSubRes = await req('/api/submissions', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        studentUsername: testUsername,
        studentName: 'Reg Test Student',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        assignment: 'Simultaneous Equations HW',
        assignmentKind: 'homework',
        submissionText: 'Q1: x=4, y=2. Q2: x=1, y=5.',
      }),
    });
    assert.equal(hwSubRes.status, 200);
    const hwSubId = hwSubRes.json?.submission?.id;
    assert.ok(hwSubId);

    const pendingQueue = await req('/api/submissions?status=pending&courseId=year-7', {
      method: 'GET',
      headers: taHeaders,
    });
    assert.equal(pendingQueue.status, 200);
    assert.ok(pendingQueue.json?.submissions?.some((s: any) => s.id === hwSubId));

    const detailRes = await req(`/api/submissions/${hwSubId}`, {
      method: 'GET',
      headers: taHeaders,
    });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json?.submission?.matchedLesson?.id, taLessonId);
    assert.equal(detailRes.json?.submission?.matchedLesson?.homeworkModelAnswerUrl, keyUpload.json.url);

    // Manual draft / Gemini context resolves the matched Lesson Model Answer key
    const manualDraftRes = await req(`/api/submissions/${hwSubId}/manual-draft`, {
      method: 'POST',
      headers: taHeaders,
      body: JSON.stringify({ gradingSystem: 'edexcel' }),
    });
    assert.equal(manualDraftRes.status, 200);
    assert.ok(
      manualDraftRes.json?.report?.questions?.some((q: any) =>
        String(q.modelSolution || '').includes('x=4, y=2')
      )
    );

    // Save in-progress review draft (must remain pending)
    const draftSaveRes = await req(`/api/submissions/${hwSubId}/review-draft`, {
      method: 'PUT',
      headers: taHeaders,
      body: JSON.stringify({
        lessonId: taLessonId,
        gradingSystem: 'edexcel',
        report: {
          generalFeedback: 'Draft in progress — check Q2 sign.',
          questions: [
            { questionNumber: 1, displayLabel: 'Q1', maxMarks: 5, earnedMarks: 5, teacherFeedback: 'Spot on' },
            { questionNumber: 2, displayLabel: 'Q2', maxMarks: 5, earnedMarks: 2.5, phase2ErrorAnalysis: 'Sign error on x', teacherFeedback: 'Check substitution' },
          ],
        },
      }),
    });
    assert.equal(draftSaveRes.status, 200);
    assert.equal(draftSaveRes.json?.submission?.status, 'pending');
    assert.ok(draftSaveRes.json?.submission?.draftSavedAt);
    assert.equal(draftSaveRes.json?.report?.earnedMarks, 7.5);
    assert.equal(draftSaveRes.json?.report?.totalMarks, 10);

    // Submit graded homework with manual override + Resend email hook verification
    const submitGradedRes = await req(`/api/submissions/${hwSubId}/publish`, {
      method: 'POST',
      headers: taHeaders,
      body: JSON.stringify({
        lessonId: taLessonId,
        gradingSystem: 'edexcel',
        manualTotalOverride: true,
        overrideEarnedMarks: 8,
        overrideTotalMarks: 10,
        report: {
          generalFeedback: 'Great work overall, watch negative signs in Q2.',
          questions: [
            { questionNumber: 1, displayLabel: 'Q1', maxMarks: 5, earnedMarks: 5, teacherFeedback: 'Perfect method' },
            { questionNumber: 2, displayLabel: 'Q2', maxMarks: 5, earnedMarks: 2.5, phase2ErrorAnalysis: 'Sign slip', teacherFeedback: 'Recheck -1' },
          ],
        },
      }),
    });
    assert.equal(submitGradedRes.status, 200);
    assert.equal(submitGradedRes.json?.submission?.status, 'graded');
    assert.equal(submitGradedRes.json?.submission?.gradedByUsername, 'assistant');
    assert.equal(submitGradedRes.json?.submission?.gradedByAssistant, true);
    assert.equal(submitGradedRes.json?.submission?.publishedReport?.earnedMarks, 8);
    assert.equal(submitGradedRes.json?.submission?.publishedReport?.totalMarks, 10);
    assert.equal(submitGradedRes.json?.notificationHook?.hookStatus, 'placeholder_logged');
    assert.equal(submitGradedRes.json?.notificationHook?.payload?.studentId, regStudentId);
    assert.equal(submitGradedRes.json?.notificationHook?.payload?.homeworkId, hwSubId);

    // Verify Students Reports immediately reflects the submitted homework grade
    const postGradeReport = await req(`/api/reports/student/${regStudentId}`, {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(postGradeReport.status, 200);
    assert.ok(postGradeReport.json?.homework?.some((h: any) => h.id === hwSubId && h.earnedMarks === 8));

    // Verify Assistants Tracker immediately reflects assistant grading workload
    const taTrackerRes = await req('/api/assistants/activity?onlyAssistants=true', {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(taTrackerRes.status, 200);
    const taSummary = taTrackerRes.json?.summaries?.find((s: any) => s.actorUsername === 'assistant');
    assert.ok(taSummary);
    assert.ok(taSummary.homeworkGraded >= 1);

    // Lead teacher receives assistant_activity notification; assistant does not receive self-notifications
    const teacherNotifs = await req('/api/notifications', { method: 'GET', headers: edHeaders });
    assert.equal(teacherNotifs.status, 200);
    assert.ok(
      (teacherNotifs.json?.notifications || []).some(
        (n: any) => n.type === 'assistant_activity' && n.targetView === 'assistants-tracker'
      )
    );
    const taNotifs = await req('/api/notifications', { method: 'GET', headers: taHeaders });
    assert.equal(taNotifs.status, 200);
    assert.equal(
      (taNotifs.json?.notifications || []).some((n: any) => n.type === 'assistant_activity'),
      false
    );

    // Verify email status endpoint (lead teacher allowed, assistant blocked)
    const emailStatusTeacher = await req('/api/email/status', { method: 'GET', headers: edHeaders });
    assert.equal(emailStatusTeacher.status, 200);
    assert.ok(['gmail-smtp', 'resend', 'local-preview'].includes(emailStatusTeacher.json?.provider));
    const emailStatusTA = await req('/api/email/status', { method: 'GET', headers: taHeaders });
    assert.equal(emailStatusTA.status, 403);

    // 11. All course folders & subfolders are hidden by default until teacher marks them visible
    const studentFoldersDefault = await req('/api/courses/year-7/folders', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(studentFoldersDefault.status, 200);
    assert.equal(studentFoldersDefault.json?.folders?.length, 0);

    const teacherFoldersDefault = await req('/api/courses/year-7/folders', {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(teacherFoldersDefault.status, 200);
    assert.equal(teacherFoldersDefault.json?.folders?.length, 10);
    assert.ok(teacherFoldersDefault.json.folders.every((f: any) => f.hiddenForStudents === true));

    const showMajor = await req('/api/courses/year-7/folders', {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: 'mf-1', hiddenForStudents: false }),
    });
    assert.equal(showMajor.status, 200);
    const showSub = await req('/api/courses/year-7/folders', {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: 'mf-1', subFolderId: 'sf-1', hiddenForStudents: false }),
    });
    assert.equal(showSub.status, 200);

    const studentFoldersAfterShow = await req('/api/courses/year-7/folders', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(studentFoldersAfterShow.status, 200);
    assert.equal(studentFoldersAfterShow.json?.folders?.length, 1);
    assert.equal(studentFoldersAfterShow.json?.folders?.[0]?.id, 'mf-1');
    assert.equal(studentFoldersAfterShow.json?.folders?.[0]?.subFolders?.length, 1);
    assert.equal(studentFoldersAfterShow.json?.folders?.[0]?.subFolders?.[0]?.id, 'sf-1');

    // Restore hidden state on mf-1 & sf-1 so default hidden state stays clean
    await req('/api/courses/year-7/folders', {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: 'mf-1', subFolderId: 'sf-1', hiddenForStudents: true }),
    });
    await req('/api/courses/year-7/folders', {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: 'mf-1', hiddenForStudents: true }),
    });

    // 12. Create New Major Folder + Sub-Folder + Delete Folders & Template Items
    const createMajorRes = await req('/api/courses/year-7/folders', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ name: 'Custom Unit 11' }),
    });
    assert.equal(createMajorRes.status, 200);
    const createdMajorId = createMajorRes.json?.created?.id;
    assert.ok(createdMajorId);
    assert.equal(createMajorRes.json?.created?.hiddenForStudents, true);

    const createSubRes = await req('/api/courses/year-7/folders', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: createdMajorId, name: 'Custom Sub A' }),
    });
    assert.equal(createSubRes.status, 200);
    const createdSubId = createSubRes.json?.created?.id;
    assert.ok(createdSubId);
    assert.equal(createSubRes.json?.created?.hiddenForStudents, true);

    const delSubRes = await req('/api/courses/year-7/folders', {
      method: 'DELETE',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: createdMajorId, subFolderId: createdSubId }),
    });
    assert.equal(delSubRes.status, 200);

    const delMajorRes = await req('/api/courses/year-7/folders', {
      method: 'DELETE',
      headers: edHeaders,
      body: JSON.stringify({ majorFolderId: createdMajorId }),
    });
    assert.equal(delMajorRes.status, 200);
    assert.ok(!delMajorRes.json?.folders?.some((f: any) => f.id === createdMajorId));

    const delTemplateRes = await req('/api/courses/year-7/materials/tpl_test_1', {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(delTemplateRes.status, 200);
    assert.ok(delTemplateRes.json?.deletedBuiltInMaterials?.includes('tpl_test_1'));

    // 13. Demo bookings CRUD
    const demoCreateRes = await req('/api/demo-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Demo Test Parent',
        phone: '+201001112233',
        level: 'Year 9',
        targetDate: 'Wed, Dec 3',
        targetDateIso: '2026-12-03',
        timeSlot: '5:30 PM Cairo',
        attendeeType: 'student_parent',
      }),
    });
    assert.equal(demoCreateRes.status, 200);
    const demoBookingId = demoCreateRes.json?.booking?.id;
    assert.ok(demoBookingId);

    const demoListRes = await req('/api/demo-bookings', { headers: edHeaders });
    assert.equal(demoListRes.status, 200);
    assert.ok(demoListRes.json?.bookings?.some((b: any) => b.id === demoBookingId));

    const demoDelRes = await req(`/api/demo-bookings/${demoBookingId}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(demoDelRes.status, 200);
    assert.ok(!demoDelRes.json?.bookings?.some((b: any) => b.id === demoBookingId));

    // 14. Monthly Exam student inline submission -> Classroom overview -> Quick-grade return & score sync
    const createExamRes = await req('/api/monthly-exams', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        courseId: 'year-7',
        title: 'Midterm Algebra Exam',
        examDate: '2026-12-10',
        dueDate: '2026-12-12T20:00',
        maxMarks: 50,
        modelAnswerText: 'Q1: x = 5 (25 marks). Q2: y = 12 (25 marks).',
      }),
    });
    assert.equal(createExamRes.status, 200);
    const createdExamId = createExamRes.json?.exam?.id;
    assert.ok(createdExamId);

    const examSubRes = await req('/api/submissions', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        studentUsername: testUsername,
        studentName: 'Reg Test Student',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        assignmentId: createdExamId,
        monthlyExamId: createdExamId,
        assignment: 'Midterm Algebra Exam',
        assignmentKind: 'monthly_exam',
        submissionText: 'Q1: x = 5. Q2: y = 10.',
      }),
    });
    assert.equal(examSubRes.status, 200);
    const examSubId = examSubRes.json?.submission?.id;
    assert.ok(examSubId);
    assert.equal(examSubRes.json?.submission?.assignmentKind, 'monthly_exam');
    assert.equal(examSubRes.json?.submission?.monthlyExamId, createdExamId);

    const overviewAfterExamUpload = await req('/api/courses/year-7/classroom-overview', {
      method: 'GET',
      headers: edHeaders,
    });
    assert.equal(overviewAfterExamUpload.status, 200);
    const examItem = (overviewAfterExamUpload.json?.items || []).find(
      (it: any) => it.id === createdExamId && it.kind === 'monthly_exam'
    );
    assert.ok(examItem, 'Monthly exam should appear in classroom-overview items');
    assert.ok((examItem.counts?.turnedIn || 0) >= 1, 'Monthly exam should reflect student turn-in');

    const examQuickReturn = await req(`/api/assignments/${createdExamId}/quick-grade`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        submissionId: examSubId,
        earnedMarks: 44,
        maxMarks: 50,
        teacherNote: 'Great algebra steps.',
        action: 'return',
      }),
    });
    assert.equal(examQuickReturn.status, 200);

    const studentExamsList = await req('/api/monthly-exams?courseId=year-7', {
      method: 'GET',
      headers: studentHeaders,
    });
    assert.equal(studentExamsList.status, 200);
    const updatedExam = (studentExamsList.json?.exams || []).find((e: any) => e.id === createdExamId);
    assert.ok(updatedExam?.scores?.some((sc: any) => Number(sc.studentId) === regStudentId && Number(sc.earnedMarks) === 44));

    await req(`/api/submissions/${examSubId}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/monthly-exams/${createdExamId}`, { method: 'DELETE', headers: edHeaders });

    // 15. Quizzes 2-option creator: MCQ Excel/Key matching + Essay PDF Homework & Quiz Model Answer
    const createMcqRes = await req('/api/quizzes', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        courseId: 'year-7',
        title: 'Linear Algebra MCQ (Excel)',
        kind: 'quiz',
        quizFormat: 'mcq_excel',
        questions: [
          {
            id: 'mq1',
            prompt: 'Solve 2x = 14',
            type: 'mcq',
            options: ['x = 5', 'x = 7', 'x = 12', 'x = 28'],
            correctAnswer: 'B',
            marks: 2,
          },
        ],
      }),
    });
    assert.equal(createMcqRes.status, 200);
    const createdMcqId = createMcqRes.json?.quiz?.id;
    assert.ok(createdMcqId);

    // Student submits option text without sending correctAnswer -> server resolves letter 'B' -> 2/2
    const mcqSubmitRes = await req('/api/assessments/submit', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        studentId: regStudentId,
        studentUsername: testUsername,
        studentName: 'Reg Test Student',
        courseId: 'year-7',
        courseTitle: 'Year 7',
        quizId: createdMcqId,
        title: 'Linear Algebra MCQ (Excel)',
        kind: 'quiz',
        questions: [{ id: 'mq1', prompt: 'Solve 2x = 14', type: 'mcq', options: ['x = 5', 'x = 7', 'x = 12', 'x = 28'], marks: 2 }],
        answers: { mq1: 'x = 7' },
      }),
    });
    assert.equal(mcqSubmitRes.status, 200);
    const mcqSubId = mcqSubmitRes.json?.submission?.id;
    assert.ok(mcqSubId);

    const mcqTeacherSub = await req(`/api/submissions/${mcqSubId}`, { headers: edHeaders });
    assert.equal(mcqTeacherSub.status, 200);
    assert.equal(mcqTeacherSub.json?.submission?.draftReport?.earnedMarks, 2);

    // Essay PDF quiz without inline questions[]
    const createEssayPdfRes = await req('/api/quizzes', {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        courseId: 'year-7',
        title: 'Geometry Proof Essay PDF',
        kind: 'essay',
        quizFormat: 'essay_pdf',
        quizFileUrl: keyUpload.json.url,
        quizFileName: 'essay_sheet.pdf',
        quizModelAnswer: 'Sum of angles in triangle equals 180.',
        maxMarks: 15,
        questions: [],
      }),
    });
    assert.equal(createEssayPdfRes.status, 200);
    const createdEssayId = createEssayPdfRes.json?.quiz?.id;
    assert.ok(createdEssayId);

    // Cleanup MCQ & Essay quiz test records
    await req(`/api/submissions/${mcqSubId}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/quizzes/${createdMcqId}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/quizzes/${createdEssayId}`, { method: 'DELETE', headers: edHeaders });

    // Cleanup test submission & lesson
    await req(`/api/submissions/${hwSubId}`, { method: 'DELETE', headers: edHeaders });
    await req(`/api/lessons/${taLessonId}`, { method: 'DELETE', headers: edHeaders });

    // Cleanup registered test student
    const cleanupUser = await req(`/api/directory/users/${regStudentId}`, {
      method: 'DELETE',
      headers: edHeaders,
    });
    assert.equal(cleanupUser.status, 200);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Resend email helpers: placeholder protection, custom domain detection, and live send hook', async () => {
  assert.equal(isPlaceholderEmail('parent.ahmed@mrhaithamhusseinig.edu'), true);
  assert.equal(isPlaceholderEmail('parent.reg.test@example.com'), true);
  assert.equal(isPlaceholderEmail('not-an-email'), true);
  assert.equal(isPlaceholderEmail('parent@gmail.com'), false);
  assert.equal(isPlaceholderEmail('noreply@mr-haithamhussein.com'), false);

  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  const prevReplyTo = process.env.RESEND_REPLY_TO;
  const prevFetch = globalThis.fetch;

  try {
    process.env.RESEND_API_KEY = 're_test_custom_domain_key';
    process.env.RESEND_FROM_EMAIL = 'Mr. Haitham Hussien <noreply@mr-haithamhussein.com>';
    process.env.RESEND_REPLY_TO = 'haitham@mr-haithamhussein.com';

    const cfg = getResendConfig();
    assert.ok(cfg);
    assert.equal(cfg.senderDomain, 'mr-haithamhussein.com');
    assert.equal(cfg.isSandboxSender, false);
    assert.equal(cfg.replyTo, 'haitham@mr-haithamhussein.com');

    const sentPayloads: any[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === 'https://api.resend.com/emails') {
        sentPayloads.push(JSON.parse(String(init?.body || '{}')));
        return Response.json({ id: 're_mock_98765' }, { status: 200 });
      }
      return prevFetch(input, init);
    }) as typeof fetch;

    // 1. Placeholder addresses are skipped safely
    const skippedRes = await notifyStudentHomeworkGraded(101, 'sub_placeholder', {
      studentName: 'Test Student',
      studentEmail: 'student@example.com',
      parentEmail: 'parent.student@mrhaithamhusseinig.edu',
      lessonName: 'Quadratics',
      courseTitle: 'Cambridge 0580',
      earnedMarks: 18,
      totalMarks: 20,
      percentage: 90,
      grade: 'A*',
      gradedBy: 'Mr. Haitham Hussien',
      gradedByUsername: 'teacher',
      gradedByAssistant: false,
      gradedAt: new Date().toISOString(),
    });
    assert.equal(skippedRes.hookStatus, 'placeholder_logged');
    assert.equal(sentPayloads.length, 0);

    // 2. Real addresses trigger live Resend API call with custom domain + reply_to
    const liveRes = await notifyStudentHomeworkGraded(101, 'sub_live', {
      studentName: 'Test Student',
      studentEmail: 'student.real@gmail.com',
      parentEmail: 'parent.real@gmail.com',
      lessonName: 'Quadratics',
      courseTitle: 'Cambridge 0580',
      earnedMarks: 18,
      totalMarks: 20,
      percentage: 90,
      grade: 'A*',
      gradedBy: 'Mr. Haitham Hussien',
      gradedByUsername: 'teacher',
      gradedByAssistant: false,
      gradedAt: new Date().toISOString(),
    });
    assert.equal(liveRes.hookStatus, 'sent_resend');
    assert.equal(liveRes.provider, 'resend');
    assert.equal(liveRes.messageId, 're_mock_98765');
    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].from, 'Mr. Haitham Hussien <noreply@mr-haithamhussein.com>');
    assert.equal(sentPayloads[0].reply_to, 'haitham@mr-haithamhussein.com');
    assert.deepEqual(sentPayloads[0].to, ['student.real@gmail.com', 'parent.real@gmail.com']);

    // 3. HTTP /api/email/status and POST /api/email/test work end-to-end with Resend
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const base = `http://127.0.0.1:${port}`;
    try {
      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: 'teacher', password: 'haitham2024' }),
      });
      const loginJson: any = await loginRes.json();
      const edHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginJson.portalToken}`,
        'X-Educator-Token': String(loginJson.educatorToken),
      };

      const statusRes = await fetch(`${base}/api/email/status`, { headers: edHeaders });
      const statusJson: any = await statusRes.json();
      assert.equal(statusRes.status, 200);
      assert.equal(statusJson.provider, 'resend');
      assert.equal(statusJson.resendConfigured, true);
      assert.equal(statusJson.senderDomain, 'mr-haithamhussein.com');
      assert.equal(statusJson.isSandboxSender, false);

      const badTestRes = await fetch(`${base}/api/email/test`, {
        method: 'POST',
        headers: edHeaders,
        body: JSON.stringify({ to: 'parent@mrhaithamhusseinig.edu' }),
      });
      assert.equal(badTestRes.status, 400);

      const okTestRes = await fetch(`${base}/api/email/test`, {
        method: 'POST',
        headers: edHeaders,
        body: JSON.stringify({ to: 'mr.haitham.verify@gmail.com' }),
      });
      const okTestJson: any = await okTestRes.json();
      assert.equal(okTestRes.status, 200);
      assert.equal(okTestJson.success, true);
      assert.equal(okTestJson.provider, 'resend');
      assert.equal(okTestJson.resendId, 're_mock_98765');
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = prevFrom;
    if (prevReplyTo === undefined) delete process.env.RESEND_REPLY_TO;
    else process.env.RESEND_REPLY_TO = prevReplyTo;
  }
});

test('Phase 0/1/3 upgrades: strict CORS, JWT pause revocation, compressed media, storage telemetry, and practice generator', async () => {
  // 1. Gzip compressed media storage roundtrip + legacy cleanup
  const mediaDir = path.join(isolatedTestDataDir, 'submissions');
  saveSubmissionMedia(mediaDir, 'test_sub_gz', {
    pageImages: ['data:image/png;base64,AAA='],
    fileBase64: 'JVBERi0xLjQ=',
    fileMimeType: 'application/pdf',
  });
  assert.equal(fs.existsSync(path.join(mediaDir, 'test_sub_gz.json.gz')), true);
  const loaded = loadSubmissionMedia(mediaDir, 'test_sub_gz');
  assert.equal(loaded?.fileMimeType, 'application/pdf');
  assert.deepEqual(loaded?.pageImages, ['data:image/png;base64,AAA=']);
  deleteSubmissionMedia(mediaDir, 'test_sub_gz');
  assert.equal(fs.existsSync(path.join(mediaDir, 'test_sub_gz.json.gz')), false);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 2. Wildcard Netlify preview origins must be rejected by strict CORS
    const badCors = await fetch(`${base}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://random-untrusted.netlify.app' },
    });
    assert.equal(badCors.status, 403);

    const goodCors = await fetch(`${base}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://mr-haithamhussein.com' },
    });
    assert.equal(goodCors.status, 204);
    assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://mr-haithamhussein.com');

    // 3. Teacher logs in and verifies /api/system/storage + creates an active student
    const teacherLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: 'teacher', password: 'haitham2024' }),
    });
    const tj: any = await teacherLogin.json();
    const edHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tj.portalToken}`,
      'X-Educator-Token': String(tj.educatorToken),
    };

    const storageRes = await fetch(`${base}/api/system/storage`, { headers: edHeaders });
    const storageJson: any = await storageRes.json();
    assert.equal(storageRes.status, 200);
    assert.equal(storageJson.success, true);
    assert.equal(typeof storageJson.stateBytes, 'number');

    const uname = `pause_check_${Date.now()}`;
    const createRes = await fetch(`${base}/api/directory/users`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        users: [
          {
            username: uname,
            password: 'StudentPass99',
            fullName: 'Pause Check Student',
            role: 'student',
            status: 'active',
          },
        ],
      }),
    });
    assert.equal(createRes.status, 200);
    const createdUser = (await createRes.json()).customUsers.find((u: any) => u.username === uname);
    assert.ok(createdUser?.id);

    const sLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'Mr.HaithamHusseinig', username: uname, password: 'StudentPass99' }),
    });
    const sj: any = await sLogin.json();
    assert.equal(sLogin.status, 200);
    const sHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sj.portalToken}`,
    };

    // Active student can generate targeted weak-spot practice for themselves
    const pracOk = await fetch(`${base}/api/practice/from-weak-spots`, {
      method: 'POST',
      headers: sHeaders,
      body: JSON.stringify({ topic: 'Quadratics' }),
    });
    const pracJson: any = await pracOk.json();
    assert.equal(pracOk.status, 200);
    assert.equal(pracJson.success, true);
    assert.ok(Array.isArray(pracJson.questions) && pracJson.questions.length === 4);

    // 4. Pausing the student immediately revokes their existing JWT token
    const pauseRes = await fetch(`${base}/api/directory/users/${createdUser.id}`, {
      method: 'PUT',
      headers: edHeaders,
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(pauseRes.status, 200);

    const blockedAfterPause = await fetch(`${base}/api/practice/from-weak-spots`, {
      method: 'POST',
      headers: sHeaders,
      body: JSON.stringify({ topic: 'Quadratics' }),
    });
    assert.equal(blockedAfterPause.status, 401);

    await fetch(`${base}/api/directory/users/${createdUser.id}`, {
      method: 'DELETE',
      headers: edHeaders,
    });

    // 5. Private invite-only diagnostic flow (closed publicly, zero feedback to student, educator-only score)
    const closedGet = await fetch(`${base}/api/diagnostics/invite/diag_nonexistent`);
    assert.equal(closedGet.status, 404);

    const inviteCreate = await fetch(`${base}/api/diagnostics/invites`, {
      method: 'POST',
      headers: edHeaders,
      body: JSON.stringify({
        trackId: 'igcse-core-0580',
        studentName: 'Diagnostic Test Student',
      }),
    });
    assert.equal(inviteCreate.status, 200);
    const inviteData: any = await inviteCreate.json();
    const diagToken = inviteData.session.token;
    assert.ok(diagToken.startsWith('diag_'));

    const studentView = await fetch(`${base}/api/diagnostics/invite/${diagToken}`);
    assert.equal(studentView.status, 200);
    const studentViewJson: any = await studentView.json();
    assert.equal(studentViewJson.invite.questions[0].acceptedAnswers, undefined);
    assert.equal(studentViewJson.invite.questions[0].numericTarget, undefined);

    const studentSubmit = await fetch(`${base}/api/diagnostics/invite/${diagToken}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName: 'Diagnostic Test Student',
        answers: {
          'c0580-1': '7.4',
          'c0580-2': '126',
          'c0580-3': '2',
        },
      }),
    });
    assert.equal(studentSubmit.status, 200);
    const submitJson: any = await studentSubmit.json();
    assert.equal(submitJson.success, true);
    assert.equal(submitJson.evaluation, undefined);
    assert.equal(submitJson.percentage, undefined);

    // Re-opening a submitted invite is closed (410)
    const reopened = await fetch(`${base}/api/diagnostics/invite/${diagToken}`);
    assert.equal(reopened.status, 410);

    // Teacher sees full evaluation privately
    const teacherSessions = await fetch(`${base}/api/diagnostics/sessions`, {
      headers: edHeaders,
    });
    assert.equal(teacherSessions.status, 200);
    const sessionsJson: any = await teacherSessions.json();
    const foundSession = sessionsJson.sessions.find((s: any) => s.token === diagToken);
    assert.equal(foundSession.status, 'completed');
    assert.ok(foundSession.evaluation.earnedMarks >= 3);
    assert.ok(Array.isArray(foundSession.evaluation.questionResults));
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
