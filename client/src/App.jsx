import { Routes, Route, Navigate } from 'react-router-dom';
import { getToken, isSuperAdmin } from './lib/api';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Test from './pages/Test';
import Result from './pages/Result';
import Practical from './pages/Practical';
import Certificate from './pages/Certificate';
import AdminLogin from './pages/AdminLogin';
import AdminOverview from './pages/AdminOverview';
import AdminResults from './pages/AdminResults';
import AdminResultDetail from './pages/AdminResultDetail';
import AdminQuestions from './pages/AdminQuestions';
import AdminStudents from './pages/AdminStudents';
import AdminUsers from './pages/AdminUsers';
import PairDevice from './pages/PairDevice';

function RequireStudent({ children }) {
  return getToken('student') ? children : <Navigate to="/login" replace />;
}
function RequireAdmin({ children }) {
  return getToken('admin') ? children : <Navigate to="/admin/login" replace />;
}
function RequireSuperAdmin({ children }) {
  if (!getToken('admin')) return <Navigate to="/admin/login" replace />;
  return isSuperAdmin() ? children : <Navigate to="/admin/questions" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/dashboard" element={<RequireStudent><Dashboard /></RequireStudent>} />
      <Route path="/test/:subjectId" element={<RequireStudent><Test /></RequireStudent>} />
      <Route path="/result/:subjectId" element={<RequireStudent><Result /></RequireStudent>} />
      <Route path="/practical/:subjectId" element={<RequireStudent><Practical /></RequireStudent>} />
      <Route path="/certificate" element={<RequireStudent><Certificate /></RequireStudent>} />
      <Route path="/pair/:token" element={<PairDevice />} />

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<RequireSuperAdmin><AdminOverview /></RequireSuperAdmin>} />
      <Route path="/admin/results" element={<RequireSuperAdmin><AdminResults /></RequireSuperAdmin>} />
      <Route path="/admin/results/:id" element={<RequireSuperAdmin><AdminResultDetail /></RequireSuperAdmin>} />
      <Route path="/admin/questions" element={<RequireAdmin><AdminQuestions /></RequireAdmin>} />
      <Route path="/admin/students" element={<RequireSuperAdmin><AdminStudents /></RequireSuperAdmin>} />
      <Route path="/admin/admins" element={<RequireSuperAdmin><AdminUsers /></RequireSuperAdmin>} />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
