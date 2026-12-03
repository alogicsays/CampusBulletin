import { randomUUID } from 'node:crypto';

const notices = new Map();
const files = new Map();
const isoDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();
const demo = (noticeId, title, description, department, category, status, publishOffset, expiryOffset) => ({
  noticeId, title, description, department, category, status, isDemo: true, notificationSent: status === 'PUBLISHED',
  createdAt: isoDays(Math.min(publishOffset - 2, -3)), updatedAt: isoDays(Math.min(publishOffset - 1, -1)),
  publishAt: isoDays(publishOffset), expiresAt: isoDays(expiryOffset), attachment: null
});
const demoNotices = [
  demo('demo-cse-exam-timetable', 'Semester Examination Timetable Released', 'The end-semester examination timetable for CSE students has been published. Please verify your course codes and reporting times.', 'Computer Science and Engineering', 'Examinations', 'PUBLISHED', -4, 21),
  demo('demo-ise-workshop', 'Technical Workshop: Practical Cloud Computing', 'Registration is open for a hands-on workshop on cloud deployment, IAM, and serverless applications. Seats are limited.', 'Information Science', 'Workshops', 'PUBLISHED', -2, 12),
  demo('demo-ec-project-exhibition', 'Project Exhibition Schedule and Guidelines', 'Final-year teams should review the exhibition slot allocation, evaluation rubric, and presentation requirements.', 'Electronics and Communication', 'Events', 'PUBLISHED', -6, 8),
  demo('demo-tp-recruitment', 'Campus Recruitment Drive: Vertex Systems', 'Eligible final-year students may register for the Vertex Systems recruitment drive before the closing date.', 'Training and Placement', 'Placements', 'PUBLISHED', -1, 15),
  demo('demo-student-cultural-fest', 'Annual Cultural Fest: Registration Now Open', 'Student Affairs invites teams to register for music, dance, literary, and theatre events for this year’s cultural fest.', 'Student Affairs', 'Announcements', 'PUBLISHED', -3, 25),
  demo('demo-mech-internal-assessment', 'Internal Assessment II Schedule', 'Mechanical Engineering students should note the revised Internal Assessment II dates and classroom allocations.', 'Mechanical Engineering', 'Circulars', 'PUBLISHED', -5, 6),
  demo('demo-library-timing', 'Library Timing Update During Examination Week', 'The central library will remain open until 8:00 PM on weekdays during the examination preparation period.', 'Student Affairs', 'Announcements', 'PUBLISHED', -7, 10),
  demo('demo-cse-seminar', 'Department Seminar: Responsible AI in Practice', 'A guest seminar on responsible AI systems will be conducted in the CSE seminar hall. All interested students are welcome.', 'Computer Science and Engineering', 'Events', 'SCHEDULED', 4, 18),
  demo('demo-ise-internship', 'Summer Internship Opportunity: Data Analytics', 'Information Science students can attend an orientation on the new summer data analytics internship programme.', 'Information Science', 'Placements', 'SCHEDULED', 9, 30),
  demo('demo-ec-sports-expired', 'Inter-Department Sports Tournament Registration', 'Registration for the inter-department sports tournament was open through the department sports coordinators.', 'Electronics and Communication', 'Events', 'EXPIRED', -18, -4)
];
export const localStore = {
  async list() { return [...notices.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt)); },
  async get(id) { return notices.get(id); },
  async put(n) { notices.set(n.noticeId, n); return n; },
  async update(id, changes) { const old = notices.get(id); if (!old) return null; const next = { ...old, ...changes, noticeId: id, updatedAt: new Date().toISOString() }; notices.set(id, next); return next; },
  async remove(id) { return notices.delete(id); },
  async saveFile(file) { const fileKey = `local/${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`; files.set(fileKey, { buffer: file.buffer, type: file.mimetype, name: file.originalname }); return fileKey; },
  async readFile(key) { return files.get(key); }
};

/** Local demo only: seed once when the transient local store has no user data. */
export async function seedDemoNotices() {
  if (notices.size) return { seeded: false, count: 0 };
  for (const notice of demoNotices) notices.set(notice.noticeId, { ...notice });
  return { seeded: true, count: demoNotices.length };
}

export function resetLocalStoreForTests() { notices.clear(); files.clear(); }
