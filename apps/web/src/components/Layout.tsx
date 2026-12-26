import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useSelectedCompetition } from "../lib/competitionContext";
import { useOrg } from "../lib/orgContext";
import { useApplyTheme } from "../lib/theme";
import { useCompetitions } from "../hooks";
import { OrgLogo, TanafosMark, Wordmark } from "./Brand";
import { Icon, Spinner } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: string;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: "/", label: "لوحة المعلومات", icon: "dashboard", end: true },
  { to: "/candidates", label: "المشاركون", icon: "groups" },
  { to: "/judges", label: "المحكّمون", icon: "gavel" },
  { to: "/questions", label: "بنك الأسئلة", icon: "quiz" },
  { to: "/results", label: "النتائج", icon: "leaderboard" },
  { to: "/settings", label: "إعدادات التقييم", icon: "tune" },
];

function CompetitionSwitcher() {
  const { data, isLoading } = useCompetitions();
  const { selectedId, setSelectedId } = useSelectedCompetition();

  // The remembered competition may belong to another association (or be gone):
  // settle on one of the current association's, or none.
  useEffect(() => {
    if (!data) return;
    if (selectedId && data.some((c) => c.id === selectedId)) return;
    setSelectedId(data[0]?.id ?? null);
  }, [data, selectedId, setSelectedId]);

  const empty = !data || data.length === 0;

  return (
    <label className="block px-4 pb-5">
      <span className="mb-1.5 block font-label-md text-xs text-on-ink/55">
        المسابقة الحالية
      </span>
      <select
        value={selectedId ?? ""}
        disabled={isLoading || empty}
        onChange={(e) => setSelectedId(e.target.value || null)}
        className="w-full rounded-lg border border-on-ink/15 bg-on-ink/[0.06] px-3 py-2 font-body-md text-sm text-on-ink outline-none focus:border-accent disabled:opacity-60 [&>option]:text-on-surface"
      >
        {empty ? <option value="">لا توجد مسابقات بعد</option> : null}
        {data?.map((competition) => (
          <option key={competition.id} value={competition.id}>
            {competition.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { current, organizations } = useOrg();
  if (!current) return null;

  return (
    <div className="flex h-full w-72 flex-col bg-ink text-on-ink">
      {/* The association whose back-office this is. */}
      <Link
        to="/organizations"
        onClick={onNavigate}
        className="group flex items-center gap-3 px-4 py-5 hover:bg-on-ink/[0.05]"
        title="تبديل الجمعية"
      >
        <OrgLogo organization={current} className="h-11 w-11" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-headline-md text-base leading-snug">
            {current.name}
          </span>
          <span className="block truncate font-body-md text-xs text-on-ink/55">
            {organizations.length > 1 ? "تبديل الجمعية" : "جمعياتي"}
          </span>
        </span>
        <Icon
          name="unfold_more"
          className="text-[20px] text-on-ink/45 group-hover:text-on-ink"
        />
      </Link>

      <CompetitionSwitcher />

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                "relative flex min-h-[44px] items-center gap-3 rounded-full px-4 font-label-md text-sm transition-colors",
                isActive
                  ? "bg-on-ink/[0.11] font-medium text-on-ink before:absolute before:inset-y-2.5 before:start-0 before:w-[3px] before:rounded-pill before:bg-accent"
                  : "text-on-ink/70 hover:bg-on-ink/[0.06] hover:text-on-ink",
              ].join(" ")
            }
          >
            <Icon name={item.icon} className="text-[22px]" />
            {item.label}
          </NavLink>
        ))}

        <div className="my-3 h-px bg-on-ink/10" />

        <NavLink
          to={`/organizations/${current.id}/settings`}
          onClick={onNavigate}
          className="flex min-h-[44px] items-center gap-3 rounded-full px-4 font-label-md text-sm text-on-ink/70 hover:bg-on-ink/[0.06] hover:text-on-ink"
        >
          <Icon name="palette" className="text-[22px]" />
          هوية الجمعية
        </NavLink>
      </nav>

      <div className="border-t border-on-ink/10 p-3">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-on-ink/10">
            <Icon name="person" className="text-[20px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-body-md text-sm">{user?.name}</span>
            <span className="block font-body-md text-xs text-on-ink/55">
              {current.role === "OWNER" ? "مالك الجمعية" : "مشرف"}
            </span>
          </span>
          <button
            onClick={logout}
            className="flex h-10 w-10 items-center justify-center rounded-full text-on-ink/70 hover:bg-on-ink/10 hover:text-on-ink"
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
          >
            <Icon name="logout" className="text-[20px]" />
          </button>
        </div>
        <div className="flex items-center gap-2 px-2 pt-2 text-on-ink/40">
          <TanafosMark className="h-4 w-4" />
          <Wordmark className="text-xs" />
        </div>
      </div>
    </div>
  );
}

/** The back-office of one association. */
export function Layout() {
  const { current, isLoading } = useOrg();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  // Dress the back-office in the association's own identity.
  useApplyTheme(current ? (current.theme ?? null) : undefined);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Spinner className="h-10 w-10 text-primary" />
      </div>
    );
  }
  // No association chosen (or none yet): the hub is where that happens.
  if (!current) return <Navigate to="/organizations" replace />;

  return (
    <div className="flex min-h-full bg-background">
      <aside className="sticky top-0 hidden h-screen shrink-0 lg:block print:hidden">
        <Sidebar />
      </aside>

      {menuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="h-full shadow-xl">
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </div>
          <button
            className="flex-1 bg-inverse-surface/50"
            aria-label="إغلاق القائمة"
            onClick={() => setMenuOpen(false)}
          />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-outline-variant bg-surface-container-lowest px-4 py-2.5 lg:hidden print:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-on-surface hover:bg-surface-container"
            aria-label="فتح القائمة"
          >
            <Icon name="menu" />
          </button>
          <OrgLogo organization={current} className="h-8 w-8" />
          <span className="truncate font-headline-md text-base text-on-surface">
            {current.name}
          </span>
        </header>

        <main className="dotted-bg min-w-0 flex-1 px-4 py-6 sm:px-container-padding sm:py-margin-lg">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * The frame around the pages that sit above any one association: the list of
 * the user's associations and the editor of one. Always in Tanafos's identity.
 */
export function HubLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-full bg-background">
      <header className="border-b border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link to="/organizations" className="flex items-center gap-2.5 text-primary">
            <TanafosMark className="h-8 w-8" tone="primary" />
            <Wordmark className="text-xl" />
          </Link>
          <span className="flex-1" />
          <span className="hidden truncate font-body-md text-sm text-on-surface-variant sm:block">
            {user?.name}
          </span>
          <button
            onClick={logout}
            className="flex min-h-[40px] items-center gap-2 rounded-full px-3 font-label-md text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <Icon name="logout" className="text-[20px]" />
            خروج
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
