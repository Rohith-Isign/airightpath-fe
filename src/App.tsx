import { lazy, Suspense, useEffect } from 'react';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import { ExamLayout } from '@/components/layout/ExamLayout';
import { GrowLayout } from '@/components/layout/GrowLayout';
import { InterviewLayout } from '@/components/layout/InterviewLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PublicOnlyRoute } from '@/components/auth/PublicOnlyRoute';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/contexts/AuthContext';
import { recordingSync } from '@/services/recording-sync.service';

// Auth pages
const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then(module => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage').then(module => ({ default: module.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage').then(module => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage').then(module => ({ default: module.ResetPasswordPage })));
const ChangePasswordPage = lazy(() => import('@/pages/auth/ChangePasswordPage').then(module => ({ default: module.ChangePasswordPage })));

// Admin pages
const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage').then(module => ({ default: module.AdminDashboardPage })));
const AdminJobsPage = lazy(() => import('@/pages/admin/AdminJobsPage').then(module => ({ default: module.AdminJobsPage })));
const JobPostFormPage = lazy(() => import('@/pages/admin/JobPostFormPage').then(module => ({ default: module.JobPostFormPage })));
const CandidateDetailsPage = lazy(() => import('@/pages/admin/CandidateDetailsPage').then(module => ({ default: module.CandidateDetailsPage })));
const UserListPage = lazy(() => import('@/pages/admin/UserListPage').then(module => ({ default: module.UserListPage })));
const ReleaseResultsAccessPage = lazy(() => import('@/pages/admin/ReleaseResultsAccessPage').then(module => ({ default: module.ReleaseResultsAccessPage })));
const LearningProgressPage = lazy(() => import('@/pages/admin/LearningProgressPage').then(module => ({ default: module.LearningProgressPage })));
const MentorRequestsPage = lazy(() => import('@/pages/admin/MentorRequestsPage').then(module => ({ default: module.MentorRequestsPage })));
const QuestionBankPage = lazy(() => import('@/pages/admin/QuestionBankPage').then(module => ({ default: module.QuestionBankPage })));
const UserDetailsPage = lazy(() => import('@/pages/admin/UserDetailsPage').then(module => ({ default: module.UserDetailsPage })));
const AtsScreeningPage = lazy(() => import('@/pages/admin/AtsScreeningPage').then(module => ({ default: module.AtsScreeningPage })));
const AtsBatchPage = lazy(() => import('@/pages/admin/AtsBatchPage').then(module => ({ default: module.AtsBatchPage })));
const AssignAssessmentPage = lazy(() => import('@/pages/admin/AssignAssessmentPage').then(module => ({ default: module.AssignAssessmentPage })));
const UploadQuestionPaperPage = lazy(() => import('@/pages/admin/UploadQuestionPaperPage').then(module => ({ default: module.UploadQuestionPaperPage })));
const ResultsPage = lazy(() => import('@/pages/admin/ResultsPage').then(module => ({ default: module.ResultsPage })));
const CandidateResultDetailPage = lazy(() => import('@/pages/admin/CandidateResultDetailPage').then(module => ({ default: module.CandidateResultDetailPage })));
const InterviewSchedulerPage = lazy(() => import('@/pages/admin/InterviewSchedulerPage').then(module => ({ default: module.InterviewSchedulerPage })));
const InterviewResultsPage = lazy(() => import('@/pages/admin/InterviewResultsPage').then(module => ({ default: module.InterviewResultsPage })));
const InterviewCandidateResultPage = lazy(() => import('@/pages/admin/InterviewCandidateResultPage').then(module => ({ default: module.InterviewCandidateResultPage })));
const JobPromptPage = lazy(() => import('@/pages/admin/JobPromptPage').then(module => ({ default: module.JobPromptPage })));

// Test Mode — admin sandbox that rehearses the candidate journey (see
// config/test-mode.ts). Nothing these pages do reaches the backend as a write.
const TestModeHubPage = lazy(() => import('@/pages/admin/testmode/TestModeHubPage').then(module => ({ default: module.TestModeHubPage })));
const TestModeAptitudePage = lazy(() => import('@/pages/admin/testmode/TestModeAptitudePage').then(module => ({ default: module.TestModeAptitudePage })));
const TestModeCodingPage = lazy(() => import('@/pages/admin/testmode/TestModeCodingPage').then(module => ({ default: module.TestModeCodingPage })));
const TestModeInterviewPage = lazy(() => import('@/pages/admin/testmode/TestModeInterviewPage').then(module => ({ default: module.TestModeInterviewPage })));

// Candidate pages
const CandidateDashboardPage = lazy(() => import('@/pages/candidate/CandidateDashboardPage').then(module => ({ default: module.CandidateDashboardPage })));
const ProfilePage = lazy(() => import('@/pages/candidate/ProfilePage').then(module => ({ default: module.ProfilePage })));
const ResumePage = lazy(() => import('@/pages/candidate/ResumePage').then(module => ({ default: module.ResumePage })));
const EventsPage = lazy(() => import('@/pages/candidate/EventsPage').then(module => ({ default: module.EventsPage })));
const MyApplicationsPage = lazy(() => import('@/pages/candidate/MyApplicationsPage').then(module => ({ default: module.MyApplicationsPage })));
const JobApplicationPage = lazy(() => import('@/pages/candidate/JobApplicationPage').then(module => ({ default: module.JobApplicationPage })));
const AssessmentListPage = lazy(() => import('@/pages/candidate/AssessmentListPage').then(module => ({ default: module.AssessmentListPage })));
const ExamInstructionsPage = lazy(() => import('@/pages/candidate/ExamInstructionsPage').then(module => ({ default: module.ExamInstructionsPage })));
const AptitudeAssessmentPage = lazy(() => import('@/pages/candidate/AptitudeAssessmentPage').then(module => ({ default: module.AptitudeAssessmentPage })));
const CodingAssessmentPage = lazy(() => import('@/pages/candidate/CodingAssessmentPage').then(module => ({ default: module.CodingAssessmentPage })));
const InterviewListPage = lazy(() => import('@/pages/candidate/InterviewListPage').then(module => ({ default: module.InterviewListPage })));
const InterviewPage = lazy(() => import('@/pages/candidate/InterviewPage').then(module => ({ default: module.InterviewPage })));
const DemoInterviewPage = lazy(() => import('@/pages/candidate/DemoInterviewPage').then(module => ({ default: module.DemoInterviewPage })));
const InterviewSummaryPage = lazy(() => import('@/pages/candidate/InterviewSummaryPage').then(module => ({ default: module.InterviewSummaryPage })));
const ResultsListPage = lazy(() => import('@/pages/candidate/ResultsListPage').then(module => ({ default: module.ResultsListPage })));
const SkillGapReportPage = lazy(() => import('@/pages/candidate/SkillGapReportPage').then(module => ({ default: module.SkillGapReportPage })));
const ResultDetailPage = lazy(() => import('@/pages/candidate/ResultDetailPage').then(module => ({ default: module.ResultDetailPage })));
const LearnPage = lazy(() => import('@/pages/candidate/LearnPage').then(module => ({ default: module.LearnPage })));
const GrowPage = lazy(() => import('@/pages/candidate/GrowPage').then(module => ({ default: module.GrowPage })));
const CareerPage = lazy(() => import('@/pages/candidate/CareerPage').then(module => ({ default: module.CareerPage })));
const CodingResultsPage = lazy(() => import('@/pages/candidate/CodingResultsPage').then(module => ({ default: module.CodingResultsPage })));
const PracticeItemPage = lazy(() => import('@/pages/candidate/PracticeItemPage').then(module => ({ default: module.PracticeItemPage })));
const MobileConnect = lazy(() => import('./pages/candidate/MobileConnect'));
// Public pages
const HomePage = lazy(() => import('@/pages/public/HomePage').then(module => ({ default: module.HomePage })));
const AboutPage = lazy(() => import('@/pages/public/AboutPage').then(module => ({ default: module.AboutPage })));
const ContactPage = lazy(() => import('@/pages/public/ContactPage').then(module => ({ default: module.ContactPage })));
const PublicProfilePage = lazy(() => import('@/pages/public/PublicProfilePage').then(module => ({ default: module.PublicProfilePage })));
const PublicShowcaseListPage = lazy(() => import('@/pages/public/PublicShowcaseListPage').then(module => ({ default: module.PublicShowcaseListPage })));

// Error pages
const NotFoundPage = lazy(() => import('@/pages/errors/NotFoundPage').then(module => ({ default: module.NotFoundPage })));
const ForbiddenPage = lazy(() => import('@/pages/errors/ForbiddenPage').then(module => ({ default: module.ForbiddenPage })));
const UnauthorizedPage = lazy(() => import('@/pages/errors/UnauthorizedPage').then(module => ({ default: module.UnauthorizedPage })));

function App() {
  const { isAuthenticated } = useAuth();

  // Finish any interview recording an earlier page left behind — a tab closed
  // or reloaded mid-interview, a laptop that slept before the upload was done.
  // It needs the candidate signed in, so it waits for that and runs on every
  // app start.
  useEffect(() => {
    if (isAuthenticated) void recordingSync.resume();
  }, [isAuthenticated]);

  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        {/* Public routes. Home is signed-out only — a logged-in user landing on
            "/" goes straight to the dashboard for their role. */}
        <Route
          path={ROUTES.PUBLIC.HOME}
          element={
            <PublicOnlyRoute>
              <HomePage />
            </PublicOnlyRoute>
          }
        />
        <Route path={ROUTES.PUBLIC.ABOUT} element={<AboutPage />} />
        <Route path={ROUTES.PUBLIC.CONTACT} element={<ContactPage />} />
        <Route path={ROUTES.PUBLIC.PUBLIC_SHOWCASE} element={<PublicShowcaseListPage />} />
        <Route path={ROUTES.PUBLIC.PUBLIC_PROFILE} element={<PublicProfilePage />} />
        <Route path="/mobile-connect" element={<MobileConnect />} />
        {/* Auth routes (redirect if already authenticated) */}
        <Route
          path={ROUTES.PUBLIC.LOGIN}
          element={
            <PublicOnlyRoute>
              <LoginPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path={ROUTES.PUBLIC.REGISTER}
          element={
            <PublicOnlyRoute>
              <RegisterPage />
            </PublicOnlyRoute>
          }
        />
        <Route path={ROUTES.PUBLIC.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
        <Route path={ROUTES.PUBLIC.RESET_PASSWORD} element={<ResetPasswordPage />} />

        {/* Admin routes */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="jobs" element={<AdminJobsPage />} />
          <Route path="jobs/create" element={<JobPostFormPage />} />
          <Route path="jobs/:jobPrefix/edit" element={<JobPostFormPage />} />
          <Route path="jobs/:jobPrefix/view" element={<JobPostFormPage />} />
          <Route path="candidates" element={<CandidateDetailsPage />} />
          <Route path="users" element={<UserListPage />} />
          <Route path="release-access" element={<ReleaseResultsAccessPage />} />
          <Route path="learning-progress" element={<LearningProgressPage />} />
          <Route path="mentor-requests" element={<MentorRequestsPage />} />
          <Route path="question-bank" element={<QuestionBankPage />} />
          <Route path="users/:email" element={<UserDetailsPage />} />
          <Route path="ats" element={<AtsScreeningPage />} />
          <Route path="ats/batch" element={<AtsBatchPage />} />
          <Route path="assessments/assign" element={<AssignAssessmentPage />} />
          <Route path="assessments/upload" element={<UploadQuestionPaperPage />} />
          <Route path="assessments/results" element={<ResultsPage />} />
          <Route path="assessments/results/:jobPrefix/:email" element={<CandidateResultDetailPage />} />
          <Route path="interviews/schedule" element={<InterviewSchedulerPage />} />
          <Route path="interviews/results" element={<InterviewResultsPage />} />
          {/* Declared after the list so the bare path still matches it. */}
          <Route path="interviews/results/:jobPrefix/:email" element={<InterviewCandidateResultPage />} />
          <Route path="prompts" element={<JobPromptPage />} />
          <Route path="test-mode" element={<TestModeHubPage />} />
          <Route path="test-mode/aptitude" element={<TestModeAptitudePage />} />
          <Route path="test-mode/coding" element={<TestModeCodingPage />} />
          {/* Phase is a prop, not a URL param: only these two phases are
              rehearsable, and a typo in the path should 404 rather than render an
              interview with no script. */}
          <Route path="test-mode/interview/technical" element={<TestModeInterviewPage phase="TECHNICAL" />} />
          <Route path="test-mode/interview/behavioral" element={<TestModeInterviewPage phase="BEHAVIORAL" />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
        </Route>

        {/* Exam routes (no sidebar/navbar — lockdown mode) */}
        <Route
          path="/candidate/exam"
          element={
            <ProtectedRoute>
              <ExamLayout />
            </ProtectedRoute>
          }
        >
          <Route path="aptitude" element={<AptitudeAssessmentPage />} />
          <Route path="coding" element={<CodingAssessmentPage />} />
        </Route>

        {/* Interview routes (no sidebar/navbar — lockdown mode) */}
        <Route
          path="/candidate/interview"
          element={
            <ProtectedRoute>
              <InterviewLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<InterviewPage />} />
          <Route path="demo" element={<DemoInterviewPage />} />
          <Route path="summary" element={<InterviewSummaryPage />} />
        </Route>

        {/* Grow route (full-width focus mode — no sidebar/navbar) */}
        <Route
          path="/candidate/grow"
          element={
            <ProtectedRoute>
              <GrowLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<GrowPage />} />
        </Route>

        {/* Candidate routes */}
        <Route
          path="/candidate"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<CandidateDashboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
          <Route path="resume" element={<ResumePage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="applications" element={<MyApplicationsPage />} />
          <Route path="apply" element={<JobApplicationPage />} />
          {/* Shareable per-job apply link (loads the job by prefix from the URL) */}
          <Route path="apply/:jobPrefix" element={<JobApplicationPage />} />
          <Route path="assessments" element={<AssessmentListPage />} />
          <Route path="instructions" element={<ExamInstructionsPage />} />
          <Route path="interviews" element={<InterviewListPage />} />
          <Route path="results" element={<ResultsListPage />} />
          <Route path="results/skill-gap" element={<SkillGapReportPage />} />
          <Route path="results/:id" element={<ResultDetailPage />} />
          <Route path="learn" element={<LearnPage />} />
          <Route path="learn/roadmap" element={<LearnPage />} />
          <Route path="learn/skills" element={<LearnPage />} />
          <Route path="career" element={<CareerPage />} />
          <Route path="learn/practice/:itemId" element={<PracticeItemPage />} />
          <Route path="learn/mistakes" element={<Navigate to="/candidate/learn" replace />} />
          <Route path="learn/coding-results" element={<CodingResultsPage />} />
          <Route path="learn/communication" element={<Navigate to="/candidate/grow?section=communication" replace />} />
        </Route>

        {/* Error routes */}
        <Route path={ROUTES.ERRORS.UNAUTHORIZED} element={<UnauthorizedPage />} />
        <Route path={ROUTES.ERRORS.FORBIDDEN} element={<ForbiddenPage />} />

        {/* Catch-all */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default App;
