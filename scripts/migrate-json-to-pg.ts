import fs from 'fs';
import path from 'path';

const dataDir = process.env.PORTAL_DATA_DIR || path.join(process.cwd(), 'data');
const stateFile = path.join(dataDir, 'portal-state.json');

function main() {
  if (!fs.existsSync(stateFile)) {
    console.error(`portal-state.json not found at ${stateFile}`);
    process.exit(1);
  }

  const state = JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
  const summary = {
    directoryUsers: Array.isArray(state.directoryUsers) ? state.directoryUsers.length : 0,
    enrollments: state.enrollments ? Object.keys(state.enrollments).length : 0,
    customCourses: Array.isArray(state.customCourses) ? state.customCourses.length : 0,
    lessons: Array.isArray(state.lessons) ? state.lessons.length : 0,
    assignments: Array.isArray(state.assignments) ? state.assignments.length : 0,
    quizzes: Array.isArray(state.quizzes) ? state.quizzes.length : 0,
    monthlyExams: Array.isArray(state.monthlyExams) ? state.monthlyExams.length : 0,
    revisions: Array.isArray(state.revisions) ? state.revisions.length : 0,
    pastPapers: Array.isArray(state.pastPapers) ? state.pastPapers.length : 0,
    submissions: Array.isArray(state.submissions) ? state.submissions.length : 0,
    outbox: Array.isArray(state.outbox) ? state.outbox.length : 0,
    notifications: Array.isArray(state.notifications) ? state.notifications.length : 0,
    demoBookings: Array.isArray(state.demoBookings) ? state.demoBookings.length : 0,
  };

  console.log('=== SMART WAY Portal State -> Postgres Dry-Run Summary ===');
  console.table(summary);
  console.log(`Schema ready: server/db/schema.sql`);

  if (!process.env.DATABASE_URL) {
    console.log('DATABASE_URL is not set; dry-run completed. Provision Railway Postgres and install `pg` to execute live import.');
    return;
  }

  console.log('DATABASE_URL detected. Apply server/db/schema.sql first via `psql "$DATABASE_URL" -f server/db/schema.sql`.');
}

main();
