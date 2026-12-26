import { Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useApplyTheme } from "../lib/theme";
import { Icon } from "../components/ui";
import { useJudgeContext } from "./api";
import { formatClock, useCountdown } from "./format";

/** Shell of the judge's space: who, where, how long the card still lasts. */
export function JudgeLayout() {
  const { user, logout } = useAuth();
  const { data: ctx } = useJudgeContext();
  useApplyTheme(ctx?.organization.theme);

  const remaining = useCountdown(user?.expiresAt);
  const expired = remaining !== null && remaining <= 0;
  const endingSoon = remaining !== null && remaining > 0 && remaining < 15 * 60;

  const orgName = ctx?.organization.name ?? "";
  const judgeName = ctx?.judge.fullName ?? user?.name ?? "";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2">
          {ctx?.organization.logo ? (
            <img
              src={ctx.organization.logo}
              alt=""
              className="h-10 w-10 shrink-0 rounded-lg border border-outline-variant bg-white object-contain"
            />
          ) : (
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary font-headline-md text-lg text-on-primary"
              aria-hidden
            >
              {orgName.trim().charAt(0) || "ت"}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="truncate font-headline-md text-base leading-tight text-on-surface">
              {ctx?.competition.name ?? "فضاء المحكّم"}
            </p>
            <p className="truncate font-body-md text-xs text-on-surface-variant">
              {orgName}
            </p>
          </div>

          {remaining !== null ? (
            <div
              className={[
                "flex shrink-0 items-center gap-1.5 rounded-pill px-3 py-1.5 font-body-md text-sm tabular-nums",
                expired || endingSoon
                  ? "bg-error-container text-on-error-container"
                  : "bg-surface-container text-on-surface-variant",
              ].join(" ")}
              title="المدّة المتبقّية من صلاحية البطاقة"
            >
              <Icon name="timer" className="text-[18px]" />
              <span className="sr-only">صلاحية البطاقة:</span>
              {expired ? "انتهت الصلاحية" : formatClock(remaining)}
            </div>
          ) : null}

          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <Icon name="gavel" className="text-[20px] text-on-surface-variant" />
            <span className="max-w-[12rem] truncate font-body-md text-sm text-on-surface">
              {judgeName}
            </span>
          </div>

          <button
            onClick={logout}
            className="flex h-11 shrink-0 items-center gap-2 rounded-full px-3 font-body-md text-sm text-on-surface-variant hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            aria-label="تسجيل الخروج"
          >
            <Icon name="logout" className="text-[20px]" />
            <span className="hidden md:inline">خروج</span>
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
