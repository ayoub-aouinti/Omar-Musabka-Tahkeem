import { useEffect, useMemo, useRef, useState } from "react";
import { exportResultsXlsx } from "../lib/exportResults";
import { toDisplayDigits } from "@tahkeem/shared";
import { useCandidateReport, useCompetition, useResults } from "../hooks";
import { useSelectedCompetition } from "../lib/competitionContext";
import { useOrg } from "../lib/orgContext";
import { api, apiErrorMessage } from "../lib/api";
import { printReports } from "../lib/printReports";
import { MARK_DOT, MARK_LABELS } from "../components/MushafPage";
import { GENDER_LABELS } from "../lib/labels";
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Icon,
  Select,
  Skeleton,
} from "../components/ui";
import type { CandidateReport, ResultRow } from "../types";

const MEDALS = ["#f6c945", "#c4c7c3", "#cd8a4b"];

type SortKey = "score" | "name" | "category" | "judgeCount";
type SortDir = "asc" | "desc";

/** Clickable column header with an ascending/descending indicator. */
function SortableTh({
  label,
  active,
  dir,
  align = "start",
  onClick,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  align?: "start" | "end";
  onClick: () => void;
}) {
  return (
    <th className={`px-4 py-3 text-${align} font-medium`}>
      <button
        type="button"
        onClick={onClick}
        className={[
          "inline-flex items-center gap-1 font-label-md text-xs font-medium",
          active ? "text-on-surface" : "text-on-surface-variant",
        ].join(" ")}
      >
        {label}
        <Icon
          name={active ? (dir === "asc" ? "arrow_upward" : "arrow_downward") : "unfold_more"}
          className="text-[16px]"
        />
      </button>
    </th>
  );
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 60) return `${toDisplayDigits(minutes)} د`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${toDisplayDigits(hours)} س`
    : `${toDisplayDigits(hours)} س ${toDisplayDigits(rest)} د`;
}

/** The two tables shared by the on-screen drawer and the printed card. */
function CandidateReportBody({ report }: { report: CandidateReport }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="font-headline-md text-xl text-on-surface">
          {report.candidate.fullName}
        </h3>
        <p className="mt-1 font-body-md text-sm text-on-surface-variant">
          {GENDER_LABELS[report.candidate.gender]} ·{" "}
          {report.candidate.category.labelAr}
          {report.candidate.teacherName
            ? ` · المعلّم: ${report.candidate.teacherName}`
            : ""}
        </p>
        {report.judges.length > 0 ? (
          <div className="mt-2 flex flex-col gap-1">
            {report.judges.map((j) => (
              <p
                key={j.id}
                className="font-body-md text-sm text-on-surface-variant"
              >
                <Icon
                  name="how_to_reg"
                  className="me-1 align-middle text-[16px]"
                />
                {j.fullName}
                <span className="ms-2 font-body-md text-xs text-on-surface-variant">
                  · مدّة التّقييم: {formatDuration(j.durationMinutes)}
                </span>
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-2 font-body-md text-sm text-on-surface-variant">
            لم يُقيَّم بعد.
          </p>
        )}
      </div>

      <section>
        <h4 className="mb-2 font-label-md text-sm font-medium text-on-surface-variant">
          الحفظ — الأسئلة
        </h4>
        <div className="overflow-hidden rounded-lg border border-outline-variant">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="bg-surface-container text-start font-label-md text-xs text-on-surface-variant">
                <th className="px-3 py-2 text-start font-medium">السّؤال</th>
                <th className="px-3 py-2 text-start font-medium">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {report.questions.map((q, i) => (
                <tr key={q.id} className="border-t border-outline-variant/60">
                  <td className="px-3 py-2 font-arabic-body text-on-surface">
                    {toDisplayDigits(i + 1)}. {q.label}
                    {q.marks?.length ? (
                      <ul className="mt-1.5 flex flex-col gap-1">
                        {q.marks.map((m, k) => (
                          <li
                            key={k}
                            className="flex flex-wrap items-center gap-x-1.5 font-body-md text-xs text-on-surface-variant"
                          >
                            <span className={`h-2 w-2 shrink-0 rounded-full ${MARK_DOT[m.kind]}`} aria-hidden />
                            <span className="font-medium text-on-surface">
                              {MARK_LABELS[m.kind]}
                            </span>
                            <span className="font-mushaf text-base leading-none text-on-surface">
                              {m.word}
                            </span>
                            <span>
                              ({m.suraNameAr}
                              {m.ayaNumber != null ? ` ${toDisplayDigits(m.ayaNumber)}` : ""})
                            </span>
                            {report.judgeCount > 1 ? <span>— {m.judge.fullName}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-on-surface" dir="ltr">
                    {q.averageScore === null
                      ? "—"
                      : `${q.averageScore.toFixed(2)} / ${q.maxScore.toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h4 className="mb-2 font-label-md text-sm font-medium text-on-surface-variant">
          المعايير العامّة للتقييم
        </h4>
        <div className="overflow-hidden rounded-lg border border-outline-variant">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="bg-surface-container text-start font-label-md text-xs text-on-surface-variant">
                <th className="px-3 py-2 text-start font-medium">المعيار</th>
                <th className="px-3 py-2 text-start font-medium">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {report.criteria.map((c) => (
                <tr key={c.id} className="border-t border-outline-variant/60">
                  <td className="px-3 py-2 text-on-surface">{c.labelAr}</td>
                  <td className="px-3 py-2 text-on-surface" dir="ltr">
                    {c.averageValue === null
                      ? "—"
                      : `${c.averageValue.toFixed(2)} / ${c.maxPoints.toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.notes.length > 0 ? (
          <div className="mt-3 flex flex-col gap-2">
            {report.notes.map((n, i) => (
              <p
                key={i}
                className="rounded-lg border border-outline-variant bg-surface-container/50 px-3 py-2 font-body-md text-sm text-on-surface"
              >
                <span className="font-medium">{n.judge.fullName}:</span>{" "}
                {n.notes}
              </p>
            ))}
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between rounded-xl border-2 border-primary bg-primary-container/10 px-4 py-3">
          <span className="font-label-md text-sm font-medium text-on-surface">
            النّتيجة النّهائيّة
          </span>
          <span className="font-headline-lg text-2xl text-primary" dir="ltr">
            {report.finalScoreOn20.toFixed(2)} / 20
          </span>
        </div>
      </section>
    </div>
  );
}

function CandidateReportDrawer({
  candidateId,
  onClose,
}: {
  candidateId: string | null;
  onClose: () => void;
}) {
  const { data, isLoading, isError, error, refetch } = useCandidateReport(
    candidateId ?? undefined,
  );

  return (
    <Drawer open={candidateId !== null} onClose={onClose} title="بطاقة النتيجة">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : isError || !data ? (
        <ErrorState message={apiErrorMessage(error)} onRetry={() => refetch()} />
      ) : (
        <CandidateReportBody report={data} />
      )}
    </Drawer>
  );
}

/** Fetch several candidates' reports, a few at a time, keeping their order. */
async function fetchReports(
  ids: string[],
  onProgress: (done: number) => void,
): Promise<CandidateReport[]> {
  const reports = new Array<CandidateReport>(ids.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < ids.length) {
      const index = next++;
      const res = await api.get<CandidateReport>(`/judging/results/${ids[index]}`);
      reports[index] = res.data;
      onProgress(++done);
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, ids.length) }, worker));
  return reports;
}

export function ResultsPage() {
  const { selectedId } = useSelectedCompetition();
  const competition = useCompetition(selectedId ?? undefined);
  const [categoryId, setCategoryId] = useState("");
  const results = useResults(selectedId ?? undefined, categoryId);
  const [viewId, setViewId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** `null` when idle; otherwise how many reports are loaded out of how many. */
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const { current } = useOrg();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const categoryLabel = useMemo(() => {
    const map = new Map<string, string>();
    competition.data?.categories.forEach((c) => map.set(c.id, c.labelAr));
    return map;
  }, [competition.data]);

  /** Overall competition rank, always by score descending, independent of the visible sort. */
  const rankByCandidateId = useMemo(() => {
    const byScore = [...(results.data ?? [])].sort(
      (a, b) => b.averageScore - a.averageScore,
    );
    const map = new Map<string, number>();
    byScore.forEach((row, index) => map.set(row.candidate.id, index + 1));
    return map;
  }, [results.data]);

  const ranked = useMemo(() => {
    const rows = [...(results.data ?? [])];
    const dir = sortDir === "asc" ? 1 : -1;
    const compare: Record<SortKey, (a: ResultRow, b: ResultRow) => number> = {
      score: (a, b) => (a.averageScore - b.averageScore) * dir,
      judgeCount: (a, b) => (a.judgeCount - b.judgeCount) * dir,
      name: (a, b) =>
        a.candidate.fullName.localeCompare(b.candidate.fullName, "ar") * dir,
      category: (a, b) =>
        (categoryLabel.get(a.candidate.categoryId) ?? "").localeCompare(
          categoryLabel.get(b.candidate.categoryId) ?? "",
          "ar",
        ) * dir,
    };
    rows.sort(compare[sortKey]);
    return rows;
  }, [results.data, sortKey, sortDir, categoryLabel]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "score" ? "desc" : "asc");
    }
  }

  /** Only what is on screen counts: a filter change never prints hidden rows. */
  const selectedIds = useMemo(
    () => ranked.filter((r) => selected.has(r.candidate.id)).map((r) => r.candidate.id),
    [ranked, selected],
  );
  const allSelected = ranked.length > 0 && selectedIds.length === ranked.length;

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selectedIds.length > 0 && !allSelected;
    }
  }, [selectedIds.length, allSelected]);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(ranked.map((r) => r.candidate.id)));
  }

  /** One A4 page per result, in the order shown in the table. */
  async function print(ids: string[]) {
    if (ids.length === 0 || printing) return;
    setExportError(null);
    setPrinting({ done: 0, total: ids.length });
    try {
      const reports = await fetchReports(ids, (done) =>
        setPrinting({ done, total: ids.length }),
      );
      await printReports(reports, current);
    } catch (err) {
      setExportError(apiErrorMessage(err, "تعذّرت الطباعة"));
    } finally {
      setPrinting(null);
    }
  }

  async function exportToExcel() {
    setExporting(true);
    setExportError(null);
    try {
      await exportResultsXlsx(
        { name: competition.data?.name ?? "المسابقة" },
        current,
        results.data ?? [],
      );
    } catch (err) {
      setExportError(apiErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  if (!selectedId) {
    return (
      <EmptyState
        icon="leaderboard"
        title="اختر مسابقة أولًا"
        hint="حدّد المسابقة من القائمة الجانبية لعرض النتائج."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline-lg text-3xl text-on-surface">النتائج</h1>
          <p className="mt-1 font-body-md text-sm text-on-surface-variant">
            ترتيب المشاركين حسب متوسّط درجات المحكّمين — {competition.data?.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">كل الأصناف</option>
            {competition.data?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelAr}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            icon="print"
            disabled={selectedIds.length === 0 || printing !== null}
            onClick={() => void print(selectedIds)}
          >
            {printing && printing.total > 1
              ? `جارٍ التحضير… ${toDisplayDigits(printing.done)} / ${toDisplayDigits(printing.total)}`
              : selectedIds.length > 0
                ? `طباعة المحدّد (${toDisplayDigits(selectedIds.length)})`
                : "طباعة المحدّد"}
          </Button>
          <Button
            variant="outline"
            icon="download"
            disabled={ranked.length === 0 || exporting}
            onClick={exportToExcel}
          >
            {exporting ? "جارٍ التصدير…" : "تصدير إكسيل"}
          </Button>
        </div>
      </header>

      {exportError ? (
        <p className="-mt-2 font-body-md text-sm text-error">{exportError}</p>
      ) : null}

      {ranked.length > 0 ? (
        <p className="-mt-2 font-body-md text-sm text-on-surface-variant">
          الإجمالي: {toDisplayDigits(ranked.length)} مشارك
          {selectedIds.length > 0
            ? ` — المحدّد للطباعة: ${toDisplayDigits(selectedIds.length)} (كل نتيجة في صفحة)`
            : " — حدّد النتائج من المربّعات لطباعتها دفعة واحدة، كل نتيجة في صفحة."}
        </p>
      ) : null}

      <Card className="overflow-hidden">
        {results.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : results.isError ? (
          <ErrorState
            message={apiErrorMessage(results.error)}
            onRetry={() => results.refetch()}
          />
        ) : ranked.length === 0 ? (
          <EmptyState
            icon="leaderboard"
            title="لا توجد نتائج بعد"
            hint="ستظهر النتائج بعد اعتماد المحكّمين لدرجاتهم."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-start font-label-md text-xs text-on-surface-variant">
                  <th className="w-10 px-4 py-3">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="تحديد كل النتائج المعروضة"
                      title="تحديد الكل"
                      checked={allSelected}
                      onChange={toggleAll}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </th>
                  <th className="px-4 py-3 text-start font-medium">الترتيب</th>
                  <SortableTh
                    label="المشارك"
                    active={sortKey === "name"}
                    dir={sortDir}
                    onClick={() => toggleSort("name")}
                  />
                  <SortableTh
                    label="الصنف"
                    active={sortKey === "category"}
                    dir={sortDir}
                    onClick={() => toggleSort("category")}
                  />
                  <SortableTh
                    label="عدد المحكّمين"
                    active={sortKey === "judgeCount"}
                    dir={sortDir}
                    onClick={() => toggleSort("judgeCount")}
                  />
                  <SortableTh
                    label="متوسّط الدرجة"
                    active={sortKey === "score"}
                    dir={sortDir}
                    onClick={() => toggleSort("score")}
                  />
                  <th className="px-4 py-3 text-start font-medium">العدد / 20</th>
                  <th className="px-4 py-3 text-start font-medium">
                    الفرع / المحفّظ(ة)
                  </th>
                  <th className="px-4 py-3 text-end font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((row) => {
                  const rank = rankByCandidateId.get(row.candidate.id) ?? 0;
                  const isMedal = rank >= 1 && rank <= 3;
                  return (
                  <tr
                    key={row.candidate.id}
                    className={[
                      "border-b border-outline-variant/60",
                      isMedal ? "row-active" : "",
                    ].join(" ")}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`تحديد نتيجة ${row.candidate.fullName}`}
                        checked={selected.has(row.candidate.id)}
                        onChange={() => toggleOne(row.candidate.id)}
                        className="h-4 w-4 cursor-pointer accent-primary"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-headline-md text-lg text-on-surface">
                        {isMedal ? (
                          <Icon
                            name="workspace_premium"
                            className="text-[22px]"
                            // medal tint
                          />
                        ) : null}
                        <span style={isMedal ? { color: MEDALS[rank - 1] } : undefined}>
                          {toDisplayDigits(rank)}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm font-medium text-on-surface">
                      {row.candidate.fullName}
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                      {categoryLabel.get(row.candidate.categoryId) ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm text-on-surface">
                      {toDisplayDigits(row.judgeCount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="font-headline-md text-lg text-primary"
                        dir="ltr"
                      >
                        {row.averageScore.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-headline-md text-lg text-on-surface" dir="ltr">
                      {row.finalScoreOn20.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                      {row.candidate.teacherName ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          icon="visibility"
                          onClick={() => setViewId(row.candidate.id)}
                        >
                          الاطّلاع
                        </Button>
                        <Button
                          variant="ghost"
                          icon="print"
                          disabled={printing !== null}
                          onClick={() => void print([row.candidate.id])}
                        >
                          طباعة
                        </Button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CandidateReportDrawer candidateId={viewId} onClose={() => setViewId(null)} />
    </div>
  );
}
