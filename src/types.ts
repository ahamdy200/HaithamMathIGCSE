export type CellType = 'code' | 'markdown';

export interface NotebookCell {
  id: string;
  type: CellType;
  content: string;
  output?: string;
  isExecuting?: boolean;
  executionCount?: number | null;
  executionTimeMs?: number;
  error?: string;
  isCollapsed?: boolean;
}

export interface SourceDocument {
  id: string;
  title: string;
  type: 'doc' | 'pdf' | 'web' | 'note';
  snippet: string;
  content: string;
  tokenCount?: number;
}

export interface DialogueTurn {
  speaker: 'Alex' | 'Jordan';
  text: string;
}

export interface AudioOverviewData {
  title: string;
  durationSeconds: number;
  turns: DialogueTurn[];
}

export interface QuestionGrading {
  questionNumber: number;
  displayLabel?: string;
  paperRef: string;
  prompt: string;
  topicExpression?: string;
  maxMarks: number;
  earnedMarks: number;
  markSchemeRef: string;
  studentWorkingFound: string;
  modelSolution: string;
  phase1Extraction?: string;
  phase2ErrorAnalysis?: string;
  phase3Solution?: string;
  status: 'correct' | 'partial' | 'incorrect';
  statusLabel?: 'CORRECT' | 'INCORRECT' | 'PARTIAL';
  errorAnalysis?: string;
  teacherFeedback: string;
}

export interface HomeworkActionPlanItem {
  title: string;
  detail: string;
}

export type GradingSystem = 'edexcel' | 'ib' | 'marks';
export type AssignmentKind = 'homework' | 'quiz' | 'essay' | 'monthly_exam';

export interface QuizQuestion {
  id: string;
  prompt: string;
  type: 'mcq' | 'short';
  options?: string[];
  correctAnswer?: string;
  marks: number;
}

export interface ClassroomAttachment {
  id: string;
  type: 'file' | 'link';
  name: string;
  url: string;
  size?: string;
}

export interface QuizDefinition {
  id: string;
  courseId: string;
  lessonId?: string;
  topicId?: string;
  status?: 'published' | 'draft';
  maxMarks?: number;
  title: string;
  kind: 'quiz' | 'essay';
  quizFormat?: 'mcq_excel' | 'mcq_pdf' | 'essay_pdf' | 'essay';
  gradingSystem: GradingSystem;
  instructions: string;
  quizFileUrl?: string;
  quizFileName?: string;
  quizModelAnswerUrl?: string;
  quizModelAnswerFileName?: string;
  quizModelAnswer?: string;
  attachments?: ClassroomAttachment[];
  dueDate?: string;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface OutboxEmailRecord {
  id: string;
  createdAt: string;
  submissionId: string;
  studentId: number;
  studentName: string;
  parentName?: string;
  to: string;
  from: string;
  subject: string;
  html: string;
  provider: 'resend' | 'gmail-smtp' | 'local-preview';
  status: 'sent' | 'logged_locally' | 'failed';
  resendId?: string;
  note?: string;
}

export type DirectoryEnrollmentStatus = 'active' | 'pending' | 'paused' | 'graduated';
export type DirectoryAttendanceMode = 'on_campus' | 'online';

export interface DirectorySeatUser {
  id: number;
  domain: string;
  username: string;
  password: string;
  fullName: string;
  role: 'student' | 'parent' | 'teacher';
  isAssistant?: boolean;
  grade?: string;
  section?: string;
  status?: DirectoryEnrollmentStatus;
  attendanceMode?: DirectoryAttendanceMode;
  phone?: string;
  parentPhone?: string;
  email?: string;
  parentEmail?: string;
  paymentMethod?: string;
  courseId?: string;
  linkedStudentId?: number;
  linkedStudentIds?: number[];
  linkedStudentName?: string;
  notes?: string;
  createdAt: string;
}

export interface HomeworkGradingReport {
  studentName: string;
  assignmentTitle: string;
  teacherName: string;
  subject: string;
  chapter?: string;
  topic?: string;
  headerTitle?: string;
  reportTitle?: string;
  submissionDate: string;
  totalMarks: number;
  earnedMarks: number;
  percentage: number;
  grade: string;
  gradingSystem?: GradingSystem;
  assignmentKind?: AssignmentKind;
  criterionBreakdown?: Array<{ label: string; score: string; note?: string }>;
  performanceLevel: string;
  generalFeedback: string;
  diagnosticReview?: string;
  actionPlan?: HomeworkActionPlanItem[];
  pdfUrl?: string;
  uploadedFile?: string;
  manualTotalOverride?: boolean;
  questions: QuestionGrading[];
  strengths: string[];
  recommendedNextSteps: string[];
  executionTimeMs?: number;
  gradingMeta?: {
    model: string;
    precisionMode?: string;
    twoPassOcrUsed?: boolean;
    pageCount?: number;
    mediaResolution?: string;
    thinkingLevel?: string;
  };
}


export interface HomeworkAssignmentRecord {
  id: string;
  courseId: string;
  courseTitle: string;
  lessonId?: string;
  topicId?: string;
  maxMarks?: number;
  status?: 'published' | 'draft';
  title: string;
  instructions: string;
  dueDate: string;
  gradingSystem: GradingSystem;
  modelAnswerKeyTitle?: string;
  hasCustomModelKey?: boolean;
  worksheetPdfUrl?: string;
  worksheetPdfName?: string;
  worksheetPdfSize?: string;
  attachments?: ClassroomAttachment[];
  createdAt: string;
  createdBy: string;
}

export interface CourseSubFolder {
  id: string;
  name: string;
  hiddenForStudents?: boolean;
}

export interface CourseMajorFolder {
  id: string;
  name: string;
  hiddenForStudents?: boolean;
  subFolders: CourseSubFolder[];
}

export type PortalNotificationType =
  | 'assignment'
  | 'homework'
  | 'quiz'
  | 'lesson'
  | 'monthly_exam'
  | 'revision'
  | 'past_paper'
  | 'report'
  | 'submission'
  | 'assistant_activity';

export interface PortalNotification {
  id: string;
  recipientRole: 'student' | 'parent' | 'teacher' | 'all';
  courseId?: string;
  studentId?: number;
  submissionId?: string;
  lessonId?: string;
  assignmentId?: string;
  quizId?: string;
  targetView?: 'dashboard' | 'course' | 'homework-studio' | 'progress' | 'assistants-tracker' | 'admin-console';
  targetTab?: 'materials' | 'quizzes' | 'homework';
  targetSection?: 'lessons' | 'monthly-exams' | 'revisions' | 'past-papers';
  targetItemId?: string;
  actionLabel?: string;
  title: string;
  message: string;
  type: PortalNotificationType;
  dueDate?: string;
  createdAt: string;
  readByUserIds: number[];
}

export interface HomeworkSubmissionRecord {
  id: string;
  studentId: number;
  studentUsername: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  lessonId?: string | null;
  assignmentId?: string | null;
  monthlyExamId?: string | null;
  assignment: string;
  assignmentKind?: AssignmentKind;
  gradingSystem?: GradingSystem;
  submissionText?: string;
  fileName?: string | null;
  fileMimeType?: string | null;
  submittedAt: string;
  status: 'pending' | 'graded';
  pageCount?: number;
  draftStatus?: 'queued' | 'generating' | 'ready' | 'failed';
  draftError?: string | null;
  draftSavedAt?: string;
  draftSavedBy?: string;
  draftReport?: HomeworkGradingReport | null;
  publishedReport?: HomeworkGradingReport | null;
  publishedAt?: string;
  reviewedBy?: string;
  gradedByUsername?: string;
  gradedByName?: string;
  gradedByAssistant?: boolean;
  teacherNote?: string;
}

export interface TeacherLessonRecord {
  id: string;
  name: string;
  courseId: string;
  courseTitle: string;
  deadline: string;
  quizTitle?: string;
  quizDueDate?: string;
  quizMaxMarks: number;
  quizPrompt?: string;
  quizFileUrl?: string;
  quizFileName?: string;
  quizModelAnswer?: string;
  quizModelAnswerUrl?: string;
  quizModelAnswerFileName?: string;
  homeworkTitle?: string;
  homeworkDueDate?: string;
  homeworkMaxMarks: number;
  homeworkNotes?: string;
  homeworkFileUrl?: string;
  homeworkFileName?: string;
  homeworkModelAnswer?: string;
  homeworkModelAnswerUrl?: string;
  homeworkModelAnswerFileName?: string;
  videoTitle?: string;
  videoDueDate?: string;
  youtubeUrl?: string;
  extraSheetsTitle?: string;
  extraSheetsDueDate?: string;
  extraSheetsUrl?: string;
  extraSheetsFileName?: string;
  extraSheetsModelAnswer?: string;
  extraSheetsModelAnswerUrl?: string;
  extraSheetsModelAnswerFileName?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export interface MonthlyExamScore {
  studentId: number;
  studentName: string;
  earnedMarks: number;
  note?: string;
  gradedAt: string;
}

export interface MonthlyExamRecord {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  examDate: string;
  dueDate?: string;
  maxMarks: number;
  examNotes?: string;
  examFileUrl?: string;
  examFileName?: string;
  modelAnswerText?: string;
  modelAnswerUrl?: string;
  modelAnswerFileName?: string;
  scores?: MonthlyExamScore[];
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export interface RevisionPackRecord {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  topic?: string;
  resourceUrl?: string;
  fileName?: string;
  videoUrl?: string;
  notes?: string;
  modelAnswerText?: string;
  modelAnswerUrl?: string;
  modelAnswerFileName?: string;
  hiddenForStudents?: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export interface PastPaperRecord {
  id: string;
  title: string;
  board: 'Cambridge' | 'Edexcel' | 'Other';
  paperCode?: string;
  sessionYear?: string;
  courseId: string;
  courseTitle: string;
  questionPaperUrl?: string;
  questionPaperFileName?: string;
  markSchemeUrl?: string;
  markSchemeFileName?: string;
  markSchemeText?: string;
  hiddenForStudents?: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export interface AssistantActivityLog {
  id: string;
  actorUsername: string;
  actorName: string;
  isAssistant: boolean;
  action: string;
  target: string;
  courseId?: string;
  details?: string;
  createdAt: string;
}

export interface AssistantWorkloadSummary {
  actorUsername: string;
  actorName: string;
  isAssistant: boolean;
  status: 'active_today' | 'active_week' | 'idle';
  lastActiveAt: string | null;
  totalActions: number;
  homeworkGraded: number;
  quizzesGraded: number;
  examMarksRecorded: number;
  contentManaged: number;
  approvalsHandled: number;
  activeGroups: string[];
}

export type ClassroomWorkState =
  | 'assigned'
  | 'turned_in'
  | 'late'
  | 'missing'
  | 'draft_graded'
  | 'returned';

export interface ClassroomStudentWorkStatus {
  studentId: number;
  studentName: string;
  studentUsername: string;
  state: ClassroomWorkState;
  submissionId?: string | null;
  earnedMarks?: number | null;
  maxMarks?: number;
  percentage?: number | null;
  grade?: string | null;
  submittedAt?: string | null;
  publishedAt?: string | null;
  draftStatus?: 'queued' | 'generating' | 'ready' | 'failed' | null;
  teacherNote?: string | null;
  fileName?: string | null;
  submissionText?: string | null;
  pageCount?: number;
}

export interface ClassroomClassworkItem {
  id: string;
  kind: 'homework' | 'quiz' | 'material' | 'video' | 'monthly_exam';
  title: string;
  description?: string;
  topicId?: string;
  status: 'published' | 'draft';
  hiddenForStudents?: boolean;
  maxMarks: number;
  dueDate?: string;
  gradingSystem?: GradingSystem;
  resourceUrl?: string;
  resourceName?: string;
  attachments?: ClassroomAttachment[];
  hasModelKey?: boolean;
  lessonId?: string;
  createdAt: string;
  counts?: {
    turnedIn: number;
    assigned: number;
    missing: number;
    draftGraded: number;
    graded: number;
    totalStudents: number;
  };
  studentStatuses?: ClassroomStudentWorkStatus[];
}

export interface ClassroomGradebookColumn {
  id: string;
  kind: 'homework' | 'quiz' | 'monthly_exam';
  title: string;
  topicId?: string;
  maxMarks: number;
  dueDate?: string;
  classAvgPct: number | null;
  classAvgMarks: number | null;
}

export interface ClassroomGradebookCell {
  state: ClassroomWorkState;
  earnedMarks: number | null;
  maxMarks: number;
  percentage: number | null;
  grade?: string | null;
  submissionId?: string | null;
  isDraftMark?: boolean;
  teacherNote?: string | null;
}

export interface ClassroomGradebookRow {
  studentId: number;
  studentName: string;
  studentUsername: string;
  overallAvg: number | null;
  cells: Record<string, ClassroomGradebookCell>;
}

export interface ClassroomRosterStudent {
  studentId: number;
  studentName: string;
  studentUsername: string;
  grade?: string;
  email?: string;
  phone?: string;
}

export interface ClassroomOverviewPayload {
  courseId: string;
  topics: CourseMajorFolder[];
  roster: ClassroomRosterStudent[];
  items: ClassroomClassworkItem[];
  gradebook: {
    columns: ClassroomGradebookColumn[];
    rows: ClassroomGradebookRow[];
  };
}
