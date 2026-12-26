import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { Spinner } from "./ui";

function Loading() {
  return (
    <div className="flex h-full items-center justify-center bg-background">
      <Spinner className="h-10 w-10 text-primary" />
    </div>
  );
}

/** The organiser's side. A signed-in judge is sent to their own interface. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <Loading />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user.role !== "ADMIN") return <Navigate to="/judge" replace />;
  return <>{children}</>;
}

/** The judge's side: anyone signed in who is seated as a judge. */
export function JudgeRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) return <Loading />;
  if (!user) return <Navigate to="/login?as=judge" replace />;
  if (!user.judgeId) return <Navigate to="/" replace />;
  return <>{children}</>;
}
