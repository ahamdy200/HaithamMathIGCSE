export interface HomeworkGradedScoreSummary {
  studentName: string;
  studentEmail?: string | null;
  parentEmail?: string | null;
  lessonName: string;
  courseTitle: string;
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
  grade: string;
  overallFeedback?: string;
  gradedBy: string;
  gradedByUsername: string;
  gradedByAssistant: boolean;
  gradedAt: string;
}

export interface HomeworkGradedHookResult {
  hookStatus: 'placeholder_logged';
  provider: 'resend-placeholder';
  payload: {
    studentId: number;
    homeworkId: string;
    scoreSummary: HomeworkGradedScoreSummary;
  };
}

/**
 * Server-side notification hook triggered immediately after an assistant or teacher
 * submits a graded homework review.
 *
 * Kept intentionally modular so Resend can be wired directly without altering
 * the grading workflow or controller endpoints.
 */
export async function notifyStudentHomeworkGraded(
  studentId: number,
  homeworkId: string,
  scoreSummary: HomeworkGradedScoreSummary
): Promise<HomeworkGradedHookResult> {
  const payload = {
    studentId,
    homeworkId,
    scoreSummary,
  };

  // TODO: Integrate Resend API for automated student/parent email notifications
  // Example future implementation:
  // const resend = new Resend(process.env.RESEND_API_KEY);
  // await resend.emails.send({
  //   from: process.env.RESEND_FROM_EMAIL || 'reports@haithammath.com',
  //   to: [scoreSummary.studentEmail, scoreSummary.parentEmail].filter(Boolean),
  //   subject: `Homework Graded: ${scoreSummary.lessonName} (${scoreSummary.earnedMarks}/${scoreSummary.totalMarks})`,
  //   html: renderGradedHomeworkEmail(scoreSummary),
  // });

  if (process.env.NODE_ENV !== 'production' || !process.env.RESEND_API_KEY) {
    console.log(
      '[Email Hook: notifyStudentHomeworkGraded]',
      JSON.stringify(payload, null, 2)
    );
  }

  return {
    hookStatus: 'placeholder_logged',
    provider: 'resend-placeholder',
    payload,
  };
}
