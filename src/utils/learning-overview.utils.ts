import type { LearnerRow, LearnerStatus } from '@/types/learning.types';
import { brandWorkbook, loadExcelJs, styleHeader } from '@/utils/results-export.utils';

export const LEARNER_STATUS: Record<
  LearnerStatus,
  { label: string; variant: 'success' | 'info' | 'warning' | 'error' | 'secondary' }
> = {
  STUCK: { label: 'Needs help', variant: 'error' },
  INACTIVE: { label: 'Not active', variant: 'warning' },
  ACTIVE: { label: 'Active', variant: 'info' },
  NOT_STARTED: { label: 'Not started', variant: 'secondary' },
  COMPLETED: { label: 'Completed', variant: 'success' },
};

const percent = (n?: number | null) => (n == null ? null : n / 100);
/** The server's own clock reading, kept as it is: Excel dates carry no time zone. */
const when = (at?: string | null) => (at ? new Date(`${at.slice(0, 19)}Z`) : null);

/** The learners as listed, one row each, and one row per skill on a second sheet. Numbers and dates stay sortable. */
export async function buildLearnersWorkbook(rows: LearnerRow[]): Promise<Blob> {
  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Rightpath';
  const pct = { numFmt: '0%' };

  const summary = workbook.addWorksheet('Learners');
  summary.columns = [
    { header: 'Name', key: 'name', width: 26 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Job ID', key: 'job', width: 18 },
    { header: 'Job Title', key: 'title', width: 30 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Stuck On', key: 'stuckOn', width: 34 },
    { header: 'Topics Completed', key: 'done', width: 18 },
    { header: 'Topics Total', key: 'total', width: 14 },
    { header: 'Progress', key: 'progress', width: 12, style: pct },
    { header: 'Average Topic Score', key: 'average', width: 20, style: pct },
    { header: 'Last Weekly Coding Score', key: 'weekly', width: 25, style: pct },
    { header: 'Best Final Coding Score', key: 'finalCoding', width: 24, style: pct },
    { header: 'Best Final Test Score', key: 'finalTest', width: 22, style: pct },
    { header: 'Tests Waiting', key: 'waiting', width: 14 },
    { header: 'Tests Missed', key: 'missed', width: 14 },
    { header: 'Last Active', key: 'active', width: 20, style: { numFmt: 'dd mmm yyyy' } },
    { header: 'Learn Access', key: 'access', width: 14 },
  ];
  const skills = workbook.addWorksheet('Skills');
  skills.columns = [
    { header: 'Name', key: 'name', width: 26 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Job ID', key: 'job', width: 18 },
    { header: 'Skill', key: 'skill', width: 24 },
    { header: 'Topics Completed', key: 'done', width: 18 },
    { header: 'Topics Total', key: 'total', width: 14 },
    { header: 'Average Topic Score', key: 'average', width: 20, style: pct },
  ];

  for (const r of rows) {
    const who = { name: r.name, email: r.email, job: r.jobPrefix || null };
    summary.addRow({
      ...who,
      title: r.jobTitle,
      status: LEARNER_STATUS[r.status].label,
      stuckOn: r.stuckOn,
      done: r.topicsCompleted,
      total: r.topicsTotal,
      progress: r.hasPlan ? percent(r.percentComplete) : null,
      average: percent(r.averageTestScore),
      weekly: percent(r.lastWeeklyScore),
      finalCoding: percent(r.bestFinalCodingScore),
      finalTest: percent(r.bestFinalTestScore),
      waiting: r.waitingTests,
      missed: r.missedTests,
      active: when(r.lastActiveAt),
      access: r.learnOn ? 'On' : 'Off',
    });
    for (const s of r.skills) {
      skills.addRow({
        ...who,
        skill: s.name,
        done: s.topicsCompleted,
        total: s.topicsTotal,
        average: percent(s.averageScore),
      });
    }
  }
  styleHeader(summary, summary.columns.length);
  styleHeader(skills, skills.columns.length);
  brandWorkbook(workbook);
  return new Blob([await workbook.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
