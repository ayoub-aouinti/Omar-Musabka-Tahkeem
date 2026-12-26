import { Navigate, Route, Routes } from "react-router-dom";
import { JudgeRoute, ProtectedRoute } from "./components/ProtectedRoute";
import { HubLayout, Layout } from "./components/Layout";
import { LoginPage } from "./pages/Login";
import { RegisterPage } from "./pages/Register";
import { JoinPage } from "./pages/Join";
import { OrganizationsPage } from "./pages/Organizations";
import { OrganizationSettingsPage } from "./pages/OrganizationSettings";
import { DashboardPage } from "./pages/Dashboard";
import { CompetitionDetailPage } from "./pages/CompetitionDetail";
import { CompetitionNewPage } from "./pages/CompetitionNew";
import { CandidatesPage } from "./pages/Candidates";
import { CandidateFormPage } from "./pages/CandidateForm";
import { JudgesPage } from "./pages/Judges";
import { QuestionsPage } from "./pages/Questions";
import { SettingsPage } from "./pages/Settings";
import { ResultsPage } from "./pages/Results";
import { JudgeLayout } from "./judge/JudgeLayout";
import { JudgeCandidatesPage } from "./judge/JudgeCandidatesPage";
import { JudgeSessionPage } from "./judge/JudgeSessionPage";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      {/* The link inside a judge's QR code. */}
      <Route path="/j" element={<JoinPage />} />
      <Route path="/j/:token" element={<JoinPage />} />

      {/* The judge's interface, inside the competition their card opens. */}
      <Route
        element={
          <JudgeRoute>
            <JudgeLayout />
          </JudgeRoute>
        }
      >
        <Route path="/judge" element={<JudgeCandidatesPage />} />
        <Route path="/judge/:candidateId" element={<JudgeSessionPage />} />
      </Route>

      {/* The organiser's associations. */}
      <Route
        element={
          <ProtectedRoute>
            <HubLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route
          path="/organizations/:id/settings"
          element={<OrganizationSettingsPage />}
        />
      </Route>

      {/* The back-office of the selected association. */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/competitions/new" element={<CompetitionNewPage />} />
        <Route path="/competitions/:id" element={<CompetitionDetailPage />} />
        <Route path="/candidates" element={<CandidatesPage />} />
        <Route path="/candidates/new" element={<CandidateFormPage />} />
        <Route path="/candidates/:id/edit" element={<CandidateFormPage />} />
        <Route path="/judges" element={<JudgesPage />} />
        <Route path="/questions" element={<QuestionsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/results" element={<ResultsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
