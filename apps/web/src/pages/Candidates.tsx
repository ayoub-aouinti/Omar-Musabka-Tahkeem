import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toDisplayDigits } from "@tahkeem/shared";
import {
  useBulkAssignJudge,
  useCandidates,
  useCompetition,
  useJudges,
  useSetAbsence,
  type CandidateFilters,
} from "../hooks";
import { useSelectedCompetition } from "../lib/competitionContext";
import { useOrg } from "../lib/orgContext";
import { exportCandidatesXlsx } from "../lib/exportCandidates";
import { useDebounce } from "../lib/useDebounce";
import { apiErrorMessage } from "../lib/api";
import { GENDER_LABELS, JUDGING_STATUS_LABELS } from "../lib/labels";
import {
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Modal,
  Select,
  Skeleton,
} from "../components/ui";
import { CandidateDrawer } from "../components/CandidateDrawer";
import type { CandidateListItem } from "../types";

const PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = Array.from({ length: 100 }, (_, i) => i + 1);

function judgingChip(candidate: CandidateListItem) {
  if (candidate.absent) {
    return (
      <Chip className="bg-error-container text-on-error-container">غائب</Chip>
    );
  }
  const submitted = candidate.judgingSessions.filter(
    (s) => s.status === "SUBMITTED",
  ).length;
  const total = candidate.judgingSessions.length;
  if (total === 0) {
    return (
      <Chip className="bg-surface-container-highest text-on-surface-variant">
        لم يبدأ
      </Chip>
    );
  }
  const label =
    submitted === total
      ? JUDGING_STATUS_LABELS.SUBMITTED
      : `${toDisplayDigits(submitted)}/${toDisplayDigits(total)} معتمد`;
  return (
    <Chip
      className={
        submitted === total
          ? "bg-primary-container text-on-primary"
          : "bg-secondary-container text-on-secondary-container"
      }
    >
      {label}
    </Chip>
  );
}

function BulkAssignModal({
  candidateIds,
  onClose,
  onDone,
}: {
  candidateIds: string[];
  onClose: () => void;
  onDone: (assigned: number) => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search);
  const judges = useJudges(debounced);
  const assign = useBulkAssignJudge();
  const [judgeIds, setJudgeIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(judgeIds), [judgeIds]);

  function toggle(id: string) {
    setJudgeIds((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  async function submit() {
    if (judgeIds.length === 0) return;
    setError(null);
    try {
      const res = await assign.mutateAsync({ judgeIds, candidateIds });
      onDone(res.assigned);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <Modal open onClose={onClose} title="إسناد محكّم" className="max-w-md">
      <div className="flex flex-col gap-4">
        {error ? (
          <Banner tone="error" onDismiss={() => setError(null)}>
            {error}
          </Banner>
        ) : null}
        <p className="font-body-md text-sm text-on-surface-variant">
          سيُسنَد المحكّم أو المحكّمون المختارون إلى{" "}
          {toDisplayDigits(candidateIds.length)} مشاركًا، فلا يُقيّمهم غيرهم.
        </p>
        <div className="relative">
          <Icon
            name="search"
            className="pointer-events-none absolute inset-y-0 end-3 my-auto text-[20px] text-on-surface-variant"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن محكّم…"
            className="w-full pe-10"
          />
        </div>
        <div className="max-h-60 overflow-auto rounded-lg border border-outline-variant">
          {judges.isLoading ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : !judges.data || judges.data.length === 0 ? (
            <p className="p-4 text-center font-body-md text-sm text-on-surface-variant">
              لا يوجد محكّمون مطابقون.
            </p>
          ) : (
            <ul>
              {judges.data.map((judge) => (
                <li key={judge.id}>
                  <label className="flex cursor-pointer items-center gap-3 border-b border-outline-variant/50 px-3 py-2 last:border-b-0 hover:bg-surface-container/50">
                    <input
                      type="checkbox"
                      checked={selectedSet.has(judge.id)}
                      onChange={() => toggle(judge.id)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="font-body-md text-sm text-on-surface">
                      {judge.fullName}
                    </span>
                    <span className="font-body-md text-xs text-on-surface-variant">
                      {GENDER_LABELS[judge.gender]}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center justify-between">
          <Chip className="bg-surface-container-highest text-on-surface-variant">
            {judgeIds.length === 0
              ? "لم يُحدَّد محكّم"
              : `${toDisplayDigits(judgeIds.length)} محكّم`}
          </Chip>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              إلغاء
            </Button>
            <Button
              icon="how_to_reg"
              loading={assign.isPending}
              disabled={judgeIds.length === 0}
              onClick={submit}
            >
              إسناد
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function CandidatesPage() {
  const { selectedId } = useSelectedCompetition();
  const competition = useCompetition(selectedId ?? undefined);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [gender, setGender] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const setAbsence = useSetAbsence();
  const [absenceError, setAbsenceError] = useState<string | null>(null);

  async function toggleAbsence(candidate: CandidateListItem) {
    const absent = !candidate.absent;
    const hasDraft = candidate.judgingSessions.some((s) => s.status !== "SUBMITTED");
    if (
      absent &&
      hasDraft &&
      !window.confirm(
        `لـ«${candidate.fullName}» تقييم غير معتمد (مسودّة). تسجيل الغياب يحذفه. هل تتابع؟`,
      )
    ) {
      return;
    }
    setAbsenceError(null);
    try {
      await setAbsence.mutateAsync({ id: candidate.id, absent });
    } catch (err) {
      setAbsenceError(apiErrorMessage(err));
    }
  }
  const { current: organization } = useOrg();

  const debouncedSearch = useDebounce(search);

  const filters = useMemo<CandidateFilters>(
    () => ({
      competitionId: selectedId ?? undefined,
      categoryId: categoryId || undefined,
      gender: gender || undefined,
      search: debouncedSearch || undefined,
      take: pageSize,
      skip: page * pageSize,
    }),
    [selectedId, categoryId, gender, debouncedSearch, page, pageSize],
  );

  const candidates = useCandidates(filters, Boolean(selectedId));

  const total = candidates.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const items = candidates.data?.items ?? [];
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const allOnPageSelected =
    items.length > 0 && items.every((c) => selectedSet.has(c.id));

  function toggleSelect(id: string) {
    setSelected((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  function toggleSelectAll() {
    if (allOnPageSelected) {
      setSelected((list) => list.filter((id) => !items.some((c) => c.id === id)));
    } else {
      setSelected((list) => [
        ...list,
        ...items.filter((c) => !list.includes(c.id)).map((c) => c.id),
      ]);
    }
  }

  if (!selectedId) {
    return (
      <EmptyState
        icon="emoji_events"
        title="اختر مسابقة أولًا"
        hint="حدّد المسابقة من القائمة الجانبية لعرض مشاركيها."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline-lg text-3xl text-on-surface">المشاركون</h1>
          <p className="mt-1 font-body-md text-sm text-on-surface-variant">
            {toDisplayDigits(total)} مشارك في {competition.data?.name ?? "المسابقة"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            icon="download"
            loading={exporting}
            disabled={total === 0}
            onClick={async () => {
              if (!selectedId) return;
              setExporting(true);
              try {
                const count = await exportCandidatesXlsx(
                  { id: selectedId, name: competition.data?.name ?? "المسابقة" },
                  organization,
                );
                setNotice(`صُدّرت قائمة ${toDisplayDigits(count)} مشارك إلى ملف إكسيل.`);
              } catch (err) {
                setNotice(`تعذّر التصدير: ${apiErrorMessage(err)}`);
              } finally {
                setExporting(false);
              }
            }}
          >
            تصدير إكسيل
          </Button>
          <Link to="/candidates/new">
            <Button icon="person_add">مشارك جديد</Button>
          </Link>
        </div>
      </header>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <label className="mb-1.5 block font-label-md text-xs text-on-surface-variant">
            بحث بالاسم
          </label>
          <div className="relative">
            <Icon
              name="search"
              className="pointer-events-none absolute inset-y-0 end-3 my-auto text-[20px] text-on-surface-variant"
            />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="اكتب اسم المشارك…"
              className="w-full pe-10"
            />
          </div>
        </div>
        <div>
          <label className="mb-1.5 block font-label-md text-xs text-on-surface-variant">
            الصنف
          </label>
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(0);
            }}
          >
            <option value="">كل الأصناف</option>
            {competition.data?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelAr}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="mb-1.5 block font-label-md text-xs text-on-surface-variant">
            الجنس
          </label>
          <Select
            value={gender}
            onChange={(e) => {
              setGender(e.target.value);
              setPage(0);
            }}
          >
            <option value="">الكل</option>
            <option value="MALE">{GENDER_LABELS.MALE}</option>
            <option value="FEMALE">{GENDER_LABELS.FEMALE}</option>
          </Select>
        </div>
        <div>
          <label className="mb-1.5 block font-label-md text-xs text-on-surface-variant">
            عدد المعروضين
          </label>
          <Select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {toDisplayDigits(size)}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {notice ? (
        <Banner tone="success" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}

      {selected.length > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
          <span className="font-body-md text-sm text-on-surface">
            {toDisplayDigits(selected.length)} مشارك محدَّد
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setSelected([])}>
              إلغاء التحديد
            </Button>
            <Button icon="how_to_reg" onClick={() => setBulkOpen(true)}>
              إسناد محكّم
            </Button>
          </div>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        {candidates.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : candidates.isError ? (
          <ErrorState
            message={apiErrorMessage(candidates.error)}
            onRetry={() => candidates.refetch()}
          />
        ) : !candidates.data || candidates.data.items.length === 0 ? (
          <EmptyState
            icon="person_search"
            title="لا يوجد مشاركون مطابقون"
            hint="جرّب تغيير كلمات البحث أو المرشّحات."
          />
        ) : (
          <div className="overflow-x-auto">
            {absenceError ? (
              <div className="p-4 pb-0">
                <Banner tone="error" onDismiss={() => setAbsenceError(null)}>
                  {absenceError}
                </Banner>
              </div>
            ) : null}
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-start font-label-md text-xs text-on-surface-variant">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="تحديد كل المشاركين في الصفحة"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 accent-primary"
                    />
                  </th>
                  <th className="px-4 py-3 text-start font-medium">الاسم</th>
                  <th className="px-4 py-3 text-start font-medium">الصنف</th>
                  <th className="px-4 py-3 text-start font-medium">الجنس</th>
                  <th className="px-4 py-3 text-start font-medium">نطاق الحفظ</th>
                  <th className="px-4 py-3 text-start font-medium">التحكيم</th>
                  <th className="px-4 py-3 text-end font-medium">الحضور</th>
                </tr>
              </thead>
              <tbody>
                {candidates.data.items.map((candidate) => (
                  <tr
                    key={candidate.id}
                    onClick={() => setOpenId(candidate.id)}
                    className={[
                      "cursor-pointer border-b border-outline-variant/60 transition-colors hover:bg-surface-container/50",
                      openId === candidate.id ? "row-active" : "",
                      candidate.absent ? "opacity-70" : "",
                    ].join(" ")}
                  >
                    <td
                      className="px-4 py-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`تحديد ${candidate.fullName}`}
                        checked={selectedSet.has(candidate.id)}
                        onChange={() => toggleSelect(candidate.id)}
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm font-medium text-on-surface">
                      <span className="flex items-center gap-2">
                        {candidate.fullName}
                        {candidate.explicitJudgeCount ? (
                          <Chip className="bg-secondary-container text-on-secondary-container">
                            <Icon name="how_to_reg" className="text-[14px]" />
                            محكّمون معيّنون
                          </Chip>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                      {candidate.category.labelAr}
                    </td>
                    <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                      {GENDER_LABELS[candidate.gender]}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="max-w-[220px] truncate font-arabic-body text-sm text-on-surface">
                          {candidate.scopeRaw}
                        </span>
                        {candidate.scopeReversed ? (
                          <Chip className="shrink-0 bg-error-container text-on-error-container">
                            مقلوب
                          </Chip>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">{judgingChip(candidate)}</td>
                    <td
                      className="px-4 py-3 text-end"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        variant={candidate.absent ? "outline" : "ghost"}
                        icon={candidate.absent ? "person_check" : "person_off"}
                        disabled={
                          setAbsence.isPending &&
                          setAbsence.variables?.id === candidate.id
                        }
                        onClick={() => void toggleAbsence(candidate)}
                      >
                        {candidate.absent ? "إلغاء الغياب" : "تسجيل غياب"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > pageSize ? (
          <div className="flex items-center justify-between border-t border-outline-variant px-4 py-3">
            <span className="font-body-md text-sm text-on-surface-variant">
              صفحة {toDisplayDigits(page + 1)} من {toDisplayDigits(pageCount)}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                icon="chevron_right"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                السابق
              </Button>
              <Button
                variant="outline"
                disabled={page + 1 >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                التالي
                <Icon name="chevron_left" className="text-[20px]" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <CandidateDrawer candidateId={openId} onClose={() => setOpenId(null)} />

      {bulkOpen ? (
        <BulkAssignModal
          candidateIds={selected}
          onClose={() => setBulkOpen(false)}
          onDone={(assigned) => {
            setBulkOpen(false);
            setSelected([]);
            setNotice(
              `تم إسناد المحكّم إلى ${toDisplayDigits(assigned)} مشاركًا.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}
