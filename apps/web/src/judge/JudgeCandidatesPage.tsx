import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toDisplayDigits } from "@tahkeem/shared";
import { apiErrorMessage } from "../lib/api";
import {
  Banner,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Skeleton,
} from "../components/ui";
import { useMarkAbsent, useMyCandidates } from "./api";
import { formatScore, formatShortDate, statusInfo } from "./format";
import type { CandidateListItem } from "./types";

const GENDER_LABEL: Record<CandidateListItem["gender"], string> = {
  MALE: "ذكر",
  FEMALE: "أنثى",
};

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function FilterChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={[
        "min-h-[44px] shrink-0 rounded-pill border px-4 font-body-md text-sm transition-colors",
        FOCUS,
        selected
          ? "border-primary bg-primary text-on-primary"
          : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function CandidateCard({
  candidate,
  onAbsent,
  marking,
}: {
  candidate: CandidateListItem;
  onAbsent: (candidate: CandidateListItem) => void;
  marking: boolean;
}) {
  const session = candidate.judgingSessions[0];
  const status = statusInfo(session);
  const done = status.status === "SUBMITTED";
  const absent = Boolean(candidate.absent);

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-headline-md text-lg leading-snug text-on-surface">
          {candidate.fullName}
        </p>
        {absent ? (
          <Chip className="shrink-0 bg-error-container text-on-error-container">
            غائب
          </Chip>
        ) : (
          <Chip className={`shrink-0 ${status.chip}`}>{status.label}</Chip>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body-md text-sm text-on-surface-variant">
        <Chip className="bg-surface-container text-on-surface">
          {candidate.category.labelAr}
        </Chip>
        {candidate.externalId != null ? (
          <span className="tabular-nums">
            المعرّف #{toDisplayDigits(candidate.externalId)}
          </span>
        ) : null}
        <span>{GENDER_LABEL[candidate.gender]}</span>
        {candidate.birthDate ? (
          <span className="tabular-nums">
            {formatShortDate(candidate.birthDate)}
          </span>
        ) : null}
      </div>

      {candidate.teacherName ? (
        <p className="font-body-md text-sm text-on-surface-variant">
          المحفّظ(ة): {candidate.teacherName}
        </p>
      ) : null}

      <div className="mt-auto flex items-end justify-between gap-3 pt-1">
        <p className="line-clamp-2 min-w-0 font-body-md text-sm text-on-surface">
          {candidate.scopeRaw}
          {candidate.scopeReversed ? (
            <span className="ms-2 text-error">(مكتوب بالمقلوب)</span>
          ) : null}
        </p>
        {absent ? null : done && session?.totalScore != null ? (
          <span className="shrink-0 font-headline-md text-xl tabular-nums text-primary">
            {formatScore(session.totalScore)}
          </span>
        ) : (
          <Icon
            name="chevron_left"
            className="shrink-0 text-[22px] text-on-surface-variant"
          />
        )}
      </div>
    </>
  );

  if (absent) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-outline-variant border-s-4 border-s-error bg-surface-container-low p-4 opacity-80">
        {body}
        <p className="border-t border-outline-variant pt-2 font-body-md text-xs leading-5 text-on-surface-variant">
          مسجَّل غائبًا، فلا يمكن تقييمه. إن حضر، تُلغي إدارة المسابقة الغياب.
        </p>
      </div>
    );
  }

  return (
    <div
      className={[
        "flex flex-col rounded-xl border border-outline-variant border-s-4 bg-surface-container-lowest transition-colors",
        status.edge,
      ].join(" ")}
    >
      <Link
        to={`/judge/${candidate.id}`}
        className={`flex flex-1 flex-col gap-2 rounded-t-xl p-4 hover:bg-surface-container-low ${done ? "rounded-b-xl" : ""} ${FOCUS}`}
      >
        {body}
      </Link>
      {done ? null : (
        <button
          type="button"
          disabled={marking}
          onClick={() => onAbsent(candidate)}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-b-xl border-t border-outline-variant px-4 font-body-md text-sm text-on-surface-variant hover:bg-surface-container hover:text-error disabled:opacity-50 ${FOCUS}`}
        >
          <Icon name="person_off" className="text-[18px]" />
          {marking ? "جارٍ التسجيل…" : "تسجيل غياب"}
        </button>
      )}
    </div>
  );
}

export function JudgeCandidatesPage() {
  const { data, isLoading, isError, error, refetch, isRefetching } =
    useMyCandidates();
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [hideDone, setHideDone] = useState(false);
  const markAbsent = useMarkAbsent();
  const [absentError, setAbsentError] = useState<string | null>(null);

  async function reportAbsent(candidate: CandidateListItem) {
    const draft = candidate.judgingSessions[0]?.status === "DRAFT_SAVED";
    const question =
      `تسجيل «${candidate.fullName}» غائبًا؟` +
      (draft ? "\nستُحذف المسودّة المحفوظة له." : "") +
      "\nلا يُلغى الغياب بعد ذلك إلا من إدارة المسابقة.";
    if (!window.confirm(question)) return;
    setAbsentError(null);
    try {
      await markAbsent.mutateAsync(candidate.id);
    } catch (err) {
      setAbsentError(apiErrorMessage(err, "تعذّر تسجيل الغياب"));
    }
  }

  const categories = useMemo(() => {
    const map = new Map<string, { labelAr: string; hizbCount: number }>();
    (data ?? []).forEach((c) => map.set(c.category.id, c.category));
    return [...map.entries()]
      .map(([id, c]) => ({ id, ...c }))
      .sort((a, b) => a.hizbCount - b.hizbCount);
  }, [data]);

  const submitted = useMemo(
    () =>
      (data ?? []).filter((c) => c.judgingSessions[0]?.status === "SUBMITTED")
        .length,
    [data],
  );
  const absentCount = useMemo(
    () => (data ?? []).filter((c) => c.absent).length,
    [data],
  );
  // Absent candidates are not owed a result, so they leave the progress count.
  const total = (data?.length ?? 0) - absentCount;
  const listed = data?.length ?? 0;

  const filtered = useMemo(() => {
    const q = search.trim();
    return (data ?? []).filter((c) => {
      if (categoryId && c.category.id !== categoryId) return false;
      if (hideDone && (c.absent || c.judgingSessions[0]?.status === "SUBMITTED")) {
        return false;
      }
      if (!q) return true;
      const idText = c.externalId != null ? String(c.externalId) : "";
      return (
        c.fullName.includes(q) ||
        idText.includes(q) ||
        (c.teacherName?.includes(q) ?? false)
      );
    });
  }, [data, search, categoryId, hideDone]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline-md text-2xl text-on-surface">المتسابقون</h1>
          {data ? (
            <p className="font-body-md text-sm text-on-surface-variant">
              اعتمدتَ نتائج{" "}
              <span className="tabular-nums">{toDisplayDigits(submitted)}</span> من{" "}
              <span className="tabular-nums">{toDisplayDigits(total)}</span>
              {absentCount > 0 ? (
                <>
                  {" "}
                  · الغائبون:{" "}
                  <span className="tabular-nums">{toDisplayDigits(absentCount)}</span>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className={`flex min-h-[44px] items-center gap-2 rounded-full px-3 font-body-md text-sm text-on-surface-variant hover:bg-surface-container ${FOCUS}`}
        >
          <Icon
            name="refresh"
            className={`text-[20px] ${isRefetching ? "animate-spin" : ""}`}
          />
          تحديث
        </button>
      </div>

      {data && total > 0 ? (
        <div
          className="h-2 overflow-hidden rounded-pill bg-surface-container-high"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={submitted}
          aria-label="تقدّم التحكيم"
        >
          <div
            className="h-full rounded-pill bg-primary transition-[width]"
            style={{ width: `${(submitted / total) * 100}%` }}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Icon
            name="search"
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[20px] text-on-surface-variant"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو المعرّف أو المحفّظ"
            aria-label="بحث في المتسابقين"
            className="min-h-[44px] w-full ps-10"
          />
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 font-body-md text-sm text-on-surface-variant">
          <input
            type="checkbox"
            checked={hideDone}
            onChange={(e) => setHideDone(e.target.checked)}
            className="h-5 w-5 accent-primary"
          />
          إخفاء المكتملين والغائبين
        </label>
      </div>

      {absentError ? (
        <Banner tone="error" onDismiss={() => setAbsentError(null)}>
          {absentError}
        </Banner>
      ) : null}

      {categories.length > 1 ? (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <FilterChip
            label="الكل"
            selected={categoryId === null}
            onClick={() => setCategoryId(null)}
          />
          {categories.map((c) => (
            <FilterChip
              key={c.id}
              label={c.labelAr}
              selected={categoryId === c.id}
              onClick={() => setCategoryId(c.id)}
            />
          ))}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          message={apiErrorMessage(error, "تعذّر تحميل المتسابقين")}
          onRetry={() => void refetch()}
        />
      ) : listed === 0 ? (
        <EmptyState
          icon="group_off"
          title="لم يُسنَد إليك أي متسابق بعد"
          hint="تواصل مع منظّم المسابقة ليعيّنك على صنف أو مجموعة من المتسابقين، ثم حدّث الصفحة."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="search_off"
          title="لا يوجد متسابق مطابق"
          hint="غيّر عبارة البحث أو الصنف المحدّد."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <CandidateCard
              key={c.id}
              candidate={c}
              onAbsent={(candidate) => void reportAbsent(candidate)}
              marking={markAbsent.isPending && markAbsent.variables === c.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}
