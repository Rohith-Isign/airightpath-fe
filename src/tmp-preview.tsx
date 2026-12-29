// @ts-nocheck
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import './index.css';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/components/ui/Toast';
import { authService } from '@/services/auth.service';
import { learningService as L } from '@/services/learning.service';
import { RoadmapPlan } from '@/components/learning/RoadmapPlan';
authService.me = () => Promise.resolve({ data: { data: { user: { email: 's@example.com', firstName: 'S', lastName: 'U' }, roles: ['CANDIDATE'], permissions: [] } } });
L.codingTests && Object.keys(L.codingTests).forEach((k) => { if (typeof L.codingTests[k] === 'function') L.codingTests[k] = () => Promise.resolve([]); });
const T = (id, title, skillName, status, testScore) => ({ id, title, skillName, status, testScore, level: 'BASIC', difficulty: 'BASIC', priority: 'HIGH', position: 1, objectives: [], reason: 'From your interview' });
const topics = [T('1', 'Java basics', 'Java', 'COMPLETED', 80), T('2', 'Loops', 'Java', 'IN_PROGRESS', 50), T('3', 'SQL joins', 'SQL', 'NOT_STARTED')];
const plan = { jobPrefix: 'DEV-2026-004', jobTitle: 'Technical Software Engineering', topics, outdated: false, generatedAt: '2026-12-20T10:00:00', progress: { topicsTotal: 3, topicsCompleted: 1, topicsInProgress: 1, percentComplete: 33 } };
const gap = (skillName, status, score) => ({ skillName, status, score, priority: 'HIGH', evidence: [], recommendedTopics: [], missingConcepts: [] });
const report = { jobPrefix: plan.jobPrefix, jobTitle: plan.jobTitle, requiredSkills: ['Java', 'SQL'], gaps: [gap('Java', 'WEAK', 45), gap('SQL', 'NEEDS_IMPROVEMENT', 60)], sources: [] };
createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider><AuthProvider><ToastProvider><main className="mx-auto max-w-6xl p-4"><RoadmapPlan plan={plan} report={report} links={[]} onOpenTopic={() => {}} onOpenChapter={() => {}} onFinal={() => {}} /></main></ToastProvider></AuthProvider></ThemeProvider></MemoryRouter>);
