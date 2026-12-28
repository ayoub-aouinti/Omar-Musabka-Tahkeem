import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  computeHifz,
  emptyTally,
  toDisplayDigits,
  type PenaltyWeights,
} from "@tahkeem/shared";
import { apiErrorMessage } from "../lib/api";
import {
  MARK_DOT,
  MARK_LABELS,
  MushafPage,
  type WordTap,
} from "../components/MushafPage";
import {
  Banner,
  Button,
  ErrorState,
  Icon,
  Modal,
  Spinner,
  Textarea,
} from "../components/ui";
import type { PassageVerse } from "../types";
import { useOpenSession, useSubmitSession } from "./api";
import { formatClock, formatDeduction, formatScore, useElapsed } from "./format";
import { useScoring, type ScoringState, type TallyKey } from "./useScoring";
import type { DirectCriterion, ErrorMark, OpenSessionResponse } from "./types";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

type Tab = "question" | "final";
type Action = "confirm" | "draft" | "finalDraft" | "finalize" | null;

const PENALTY_ROWS: ReadonlyArray<{
  key: TallyKey;
  label: string;
  hint: string;
  weightKey: keyof PenaltyWeights;
}> = [
  { key: "talathum", label: "تلعثم", hint: "تعثّر ثم استدرك وحده", weightKey: "talathum" },
  { key: "tanbih", label: "تنبيه", hint: "نبّهه المحكّم بإشارة", weightKey: "tanbih" },
  { key: "fath", label: "فتح", hint: "لقّنه المحكّم الكلمة", weightKey: "fath" },
];

export function JudgeSessionPage() {
  const { candidateId = "" } = useParams<{ candidateId: string }>();
  const { data, isLoading, isError, error, refetch } = useOpenSession(candidateId);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner className="h-10 w-10 text-primary" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="mx-auto max-w-lg">
        <ErrorState
          message={apiErrorMessage(error, "تعذّر فتح جلسة التحكيم")}
          onRetry={() => void refetch()}
        />
        <p className="text-center">
          <Link to="/judge" className={`font-body-md text-sm text-primary underline ${FOCUS}`}>
            العودة إلى قائمة المتسابقين
          </Link>
        </p>
      </div>
    );
  }
  // Keyed so switching candidate resets every local tally.
  return <JudgeSession key={data.session.id} candidateId={candidateId} data={data} />;
}

function JudgeSession({
  candidateId,
  data,
}: {
  candidateId: string;
  data: OpenSessionResponse;
}) {
  const elapsed = useElapsed();
  const scoring = useScoring(data);
  const submit = useSubmitSession(candidateId);

  const [current, setCurrent] = useState(0);
  const [tab, setTab] = useState<Tab>("question");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** The word whose error menu is open. */
  const [picked, setPicked] = useState<WordTap | null>(null);

  const readOnly = data.session.status === "SUBMITTED";
  const questions = data.questions;
  const total = questions.length;
  const passage = questions[current];
  const hasNext = current < total - 1;
  const busy = action !== null;

  const questionLabel = `السؤال ${toDisplayDigits(current + 1)} من ${toDisplayDigits(total)}`;
  const currentTally = passage ? scoring.tallyFor(passage.question.id) : emptyTally();

  // This question's own contribution to عدد الحفظ, for the live breakdown.
  const questionHifz = useMemo(
    () =>
      computeHifz({
        baseScore: data.scoring.pointsPerQuestion,
        questionCount: 1,
        weights: data.scoring.weights,
        tallies: [currentTally],
      }),
    [data.scoring, currentTally],
  );

  // Close the mobile sheet with Escape.
  useEffect(() => {
    if (!sheetOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [sheetOpen]);

  const currentMarks = passage ? scoring.marksFor(passage.question.id) : [];

  const goTo = useCallback((index: number) => {
    setPicked(null);
    setCurrent(index);
    setSaveError(null);
  }, []);

  const openPanel = useCallback((next: Tab) => {
    setTab(next);
    setSheetOpen(true);
  }, []);

  /** Save the open question's خاصّة tallies; `confirm` locks it in. */
  const saveQuestion = useCallback(
    async (confirm: boolean) => {
      if (!passage) return;
      const questionId = passage.question.id;
      setAction(confirm ? "confirm" : "draft");
      setSaveError(null);
      setNotice(null);
      try {
        await submit.mutateAsync(
          scoring.buildQuestionBody(data.session.id, questionId, confirm),
        );
        scoring.markConfirmed(questionId, confirm);
        setSheetOpen(false);
        if (confirm && hasNext) setCurrent((c) => c + 1);
        else if (confirm) setTab("final");
        else setNotice("حُفظت مسودّة هذا السؤال.");
      } catch (e) {
        setSaveError(apiErrorMessage(e, "تعذّر الحفظ"));
      } finally {
        setAction(null);
      }
    },
    [passage, scoring, data.session.id, submit, hasNext],
  );

  /** Save the عامّة criteria (finalize=false), or commit the whole result. */
  const runFinal = useCallback(
    async (finalize: boolean) => {
      setAction(finalize ? "finalize" : "finalDraft");
      setSaveError(null);
      setNotice(null);
      try {
        await submit.mutateAsync(scoring.buildFinalBody(data.session.id, finalize));
        setNotice(
          finalize
            ? "تم اعتماد نتيجة المتسابق."
            : "حُفظت المعايير العامّة كمسودّة.",
        );
        if (finalize) setSheetOpen(false);
      } catch (e) {
        setSaveError(apiErrorMessage(e, finalize ? "تعذّر الاعتماد" : "تعذّر الحفظ"));
      } finally {
        setAction(null);
        setConfirmOpen(false);
      }
    },
    [scoring, data.session.id, submit],
  );

  const feedback = (
    <>
      {scoring.autoCancelAlert ? (
        <Banner tone="error" onDismiss={scoring.dismissAutoCancelAlert}>
          <strong className="block">أُلغي السؤال تلقائيًا</strong>
          {scoring.autoCancelAlert}
        </Banner>
      ) : null}
      {saveError ? (
        <Banner tone="error" onDismiss={() => setSaveError(null)}>
          {saveError}
        </Banner>
      ) : null}
      {notice ? (
        <Banner tone="success" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}
    </>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pb-40 pt-4 lg:pb-8">
      {/* candidate header */}
      <div className="mb-4 flex items-center gap-3">
        <Link
          to="/judge"
          aria-label="العودة إلى قائمة المتسابقين"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container ${FOCUS}`}
        >
          <Icon name="arrow_forward" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-headline-md text-xl text-on-surface">
            {data.candidate.fullName}
          </h1>
          <p className="truncate font-body-md text-sm text-on-surface-variant">
            {data.candidate.category.labelAr} — {data.candidate.scopeRaw}
          </p>
        </div>
        <div
          className="shrink-0 rounded-pill bg-surface-container px-3 py-1.5 font-body-md text-sm tabular-nums text-on-surface-variant"
          title="مدّة الجلسة"
        >
          {formatClock(elapsed)}
        </div>
      </div>

      {readOnly ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-3 font-body-md text-sm text-on-primary">
          <Icon name="verified" className="text-[20px]" />
          نتيجة معتمدة، للعرض فقط. المجموع{" "}
          <span className="tabular-nums">
            {formatScore(scoring.score.total)} / {formatScore(scoring.score.maxTotal)}
          </span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">
        {/* ── mushaf column ── */}
        <section className="min-w-0">
          <div className="mb-3 flex items-center gap-2">
            <NavButton
              icon="chevron_right"
              label="السؤال السابق"
              disabled={current === 0}
              onClick={() => goTo(Math.max(0, current - 1))}
            />
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-2">
              {questions.map((q, i) => {
                const confirmed = scoring.isConfirmed(q.question.id);
                const active = i === current;
                return (
                  <button
                    key={q.question.id}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={active ? "step" : undefined}
                    aria-label={`السؤال ${i + 1}${confirmed ? " (مؤكَّد)" : ""}`}
                    className={[
                      "flex h-11 min-w-[44px] items-center justify-center rounded-pill px-3 font-body-md text-sm font-semibold tabular-nums transition-colors",
                      FOCUS,
                      active
                        ? "bg-primary text-on-primary"
                        : confirmed
                          ? "bg-primary-fixed text-on-primary-fixed"
                          : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest",
                    ].join(" ")}
                  >
                    {confirmed && !active ? (
                      <Icon name="check" className="text-[18px]" />
                    ) : (
                      toDisplayDigits(i + 1)
                    )}
                  </button>
                );
              })}
            </div>
            <NavButton
              icon="chevron_left"
              label="السؤال التالي"
              disabled={!hasNext}
              onClick={() => goTo(Math.min(total - 1, current + 1))}
            />
          </div>

          {passage ? (
            <>
              <p className="mb-2 text-center font-body-md text-sm text-on-surface-variant">
                <span className="font-semibold text-on-surface">{questionLabel}</span>
                <span className="mx-2" aria-hidden>
                  |
                </span>
                {passage.label}
              </p>
              <MushafPage
                verses={passage.page.verses as unknown as PassageVerse[]}
                pages={passage.page.pages}
                marks={currentMarks}
                activeWord={picked}
                onWordTap={readOnly ? undefined : setPicked}
              />
              <p className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-body-md text-xs text-on-surface-variant">
                {readOnly ? null : (
                  <span>اضغط على الكلمة التي وقع فيها الخطأ لتسجيله في موضعه.</span>
                )}
                {PENALTY_ROWS.map((row) => (
                  <span key={row.key} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${MARK_DOT[row.key]}`} aria-hidden />
                    {row.label}
                  </span>
                ))}
              </p>
              {picked ? (
                <WordMenu
                  tap={picked}
                  weights={data.scoring.weights}
                  cancelled={currentTally.cancelled}
                  marks={currentMarks}
                  onPick={(kind) => {
                    scoring.addMark(passage.question.id, {
                      verseId: picked.verseId,
                      wordIndex: picked.wordIndex,
                      word: picked.word,
                      kind,
                    });
                    setPicked(null);
                  }}
                  onRemove={(index) => scoring.removeMark(passage.question.id, index)}
                  onClose={() => setPicked(null)}
                />
              ) : null}
            </>
          ) : (
            <p className="py-12 text-center font-body-md text-sm text-on-surface-variant">
              لا توجد أسئلة لهذا المتسابق.
            </p>
          )}
        </section>

        {/* ── scoring panel: sticky column on desktop, bottom sheet on phones ── */}
        {sheetOpen ? (
          <div
            className="fixed inset-0 z-40 bg-inverse-surface/40 lg:hidden"
            onClick={() => setSheetOpen(false)}
            aria-hidden
          />
        ) : null}
        <aside
          aria-label="لوحة التقييم"
          className={[
            "flex-col overflow-hidden border-outline-variant bg-surface-container-lowest",
            "lg:sticky lg:inset-auto lg:top-20 lg:z-auto lg:flex lg:max-h-[calc(100vh-6rem)] lg:rounded-xl lg:border",
            sheetOpen
              ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] rounded-t-2xl border-t"
              : "hidden",
          ].join(" ")}
        >
          <div className="flex items-center gap-1 border-b border-outline-variant p-2" role="tablist">
            <TabButton active={tab === "question"} onClick={() => setTab("question")}>
              تقييم السؤال
            </TabButton>
            <TabButton active={tab === "final"} onClick={() => setTab("final")}>
              المعايير العامّة والاعتماد
              <span className="ms-1 tabular-nums opacity-80">
                ({toDisplayDigits(scoring.confirmed.size)}/{toDisplayDigits(total)})
              </span>
            </TabButton>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              aria-label="إغلاق لوحة التقييم"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container lg:hidden ${FOCUS}`}
            >
              <Icon name="keyboard_arrow_down" />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            {feedback}
            {tab === "question" && passage ? (
              <QuestionPanel
                questionLabel={questionLabel}
                weights={data.scoring.weights}
                tally={currentTally}
                marks={currentMarks}
                onRemoveMark={(index) =>
                  scoring.removeMark(passage.question.id, index)
                }
                hifz={questionHifz}
                readOnly={readOnly}
                busy={busy}
                confirming={action === "confirm"}
                savingDraft={action === "draft"}
                isConfirmed={scoring.isConfirmed(passage.question.id)}
                hasNext={hasNext}
                onCount={(key, value) =>
                  scoring.setCount(passage.question.id, key, value)
                }
                onCancelled={(value) =>
                  scoring.setCancelled(passage.question.id, value)
                }
                onConfirm={() => void saveQuestion(true)}
                onSaveDraft={() => void saveQuestion(false)}
              />
            ) : null}
            {tab === "final" ? (
              <FinalPanel
                criteria={data.scoring.directCriteria}
                scoring={scoring}
                totalQuestions={total}
                readOnly={readOnly}
                busy={busy}
                savingDraft={action === "finalDraft"}
                finalizing={action === "finalize"}
                onSaveDraft={() => void runFinal(false)}
                onFinalize={() => setConfirmOpen(true)}
              />
            ) : null}
          </div>

          <div className="flex items-center justify-between border-t border-outline-variant bg-accent-container px-4 py-3 text-on-accent-container">
            <span className="font-body-md text-sm">المجموع</span>
            <span className="font-headline-md text-2xl tabular-nums">
              {formatScore(scoring.score.total)} / {formatScore(scoring.score.maxTotal)}
            </span>
          </div>
        </aside>
      </div>

      {/* ── phone action bar ── */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-outline-variant bg-surface-container-lowest px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        {!sheetOpen && (saveError || notice || scoring.autoCancelAlert) ? (
          <div className="mb-2 flex flex-col gap-2">{feedback}</div>
        ) : null}
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <p className="font-body-md text-xs text-on-surface-variant">المجموع</p>
            <p className="font-headline-md text-xl tabular-nums text-on-surface">
              {formatScore(scoring.score.total)} / {formatScore(scoring.score.maxTotal)}
            </p>
          </div>
          <Button
            className="min-h-[48px] flex-1"
            icon="edit_note"
            onClick={() => openPanel("question")}
          >
            {readOnly ? "عرض تقييم السؤال" : "تقييم هذا السؤال"}
          </Button>
        </div>
        <Button
          variant="outline"
          className="mt-2 min-h-[48px] w-full"
          icon="fact_check"
          onClick={() => openPanel("final")}
        >
          {readOnly
            ? "عرض النتيجة النهائية"
            : `المعايير العامّة والاعتماد (${toDisplayDigits(scoring.confirmed.size)}/${toDisplayDigits(total)})`}
        </Button>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => (action === "finalize" ? undefined : setConfirmOpen(false))}
        title="اعتماد النتيجة النهائية"
      >
        <p className="font-body-md text-sm leading-relaxed text-on-surface">
          بعد الاعتماد لا يمكن تعديل النتيجة. المجموع الذي سيُسجَّل:{" "}
          <strong className="tabular-nums">
            {formatScore(scoring.score.total)} / {formatScore(scoring.score.maxTotal)}
          </strong>
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="ghost"
            className="min-h-[44px]"
            disabled={action === "finalize"}
            onClick={() => setConfirmOpen(false)}
          >
            إلغاء
          </Button>
          <Button
            className="min-h-[44px]"
            icon="verified"
            loading={action === "finalize"}
            onClick={() => void runFinal(true)}
          >
            اعتماد النتيجة
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ─────────────────────────── question (خاصّة) ───────────────────────────

function QuestionPanel(props: {
  questionLabel: string;
  weights: PenaltyWeights;
  tally: { talathum: number; tanbih: number; fath: number; cancelled: boolean };
  marks: ErrorMark[];
  onRemoveMark: (index: number) => void;
  hifz: {
    pointsPerQuestion: number;
    talathumPenalty: number;
    tanbihPenalty: number;
    fathPenalty: number;
    cancelledPenalty: number;
    score: number;
  };
  readOnly: boolean;
  busy: boolean;
  confirming: boolean;
  savingDraft: boolean;
  isConfirmed: boolean;
  hasNext: boolean;
  onCount: (key: TallyKey, value: number) => void;
  onCancelled: (value: boolean) => void;
  onConfirm: () => void;
  onSaveDraft: () => void;
}) {
  const { tally, hifz, weights, readOnly, busy } = props;

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-headline-md text-lg text-on-surface">
            {props.questionLabel}
          </h2>
          <p className="font-body-md text-xs text-on-surface-variant">
            المعايير الخاصّة (الحفظ)
          </p>
        </div>
        <span
          className={[
            "rounded-pill px-3 py-1 font-body-md text-xs font-semibold",
            props.isConfirmed
              ? "bg-primary text-on-primary"
              : "bg-surface-container-high text-on-surface-variant",
          ].join(" ")}
        >
          {props.isConfirmed ? "مؤكَّد" : "مسودّة"}
        </span>
      </div>

      <div className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
        {PENALTY_ROWS.map((row) => {
          const count = tally[row.key];
          const deduction = tally.cancelled ? 0 : count * weights[row.weightKey];
          return (
            <div key={row.key} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="font-body-md text-base font-semibold text-on-surface">
                  {row.label}
                </p>
                <p className="font-body-md text-xs text-on-surface-variant">
                  {row.hint}
                </p>
                <p className="font-body-md text-xs tabular-nums text-on-surface-variant">
                  {toDisplayDigits(count)} × {formatScore(weights[row.weightKey])} ={" "}
                  {formatDeduction(deduction)}
                </p>
              </div>
              <Stepper
                label={row.label}
                value={count}
                // Errors pinned to a word are removed from the word, not here.
                min={props.marks.filter((m) => m.kind === row.key).length}
                disabled={readOnly || tally.cancelled}
                onChange={(v) => props.onCount(row.key, v)}
              />
            </div>
          );
        })}

        <label className="flex cursor-pointer items-center justify-between gap-3 p-3">
          <span className="min-w-0">
            <span className="block font-body-md text-base font-semibold text-on-surface">
              ملغى
            </span>
            <span className="block font-body-md text-xs text-on-surface-variant">
              {tally.cancelled
                ? `يُلغى السؤال كاملًا = ${formatDeduction(hifz.pointsPerQuestion)}`
                : "السؤال محتسب"}
            </span>
          </span>
          <Toggle
            checked={tally.cancelled}
            disabled={readOnly}
            onChange={props.onCancelled}
            label="إلغاء السؤال"
          />
        </label>
      </div>

      {props.marks.length > 0 ? (
        <div className="rounded-xl border border-outline-variant p-3">
          <p className="mb-2 font-body-md text-xs text-on-surface-variant">
            الأخطاء المسجَّلة في مواضعها ({toDisplayDigits(props.marks.length)})
          </p>
          <ul className="flex flex-wrap gap-2">
            {props.marks.map((mark, index) => (
              <li
                key={`${mark.verseId}-${mark.wordIndex}-${index}`}
                className="inline-flex items-center gap-1.5 rounded-pill border border-outline-variant bg-surface-container-lowest py-1 pe-1 ps-3"
              >
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${MARK_DOT[mark.kind]}`} aria-hidden />
                <span className="font-body-md text-xs text-on-surface-variant">
                  {MARK_LABELS[mark.kind]}
                </span>
                <span className="font-mushaf text-lg leading-none text-on-surface">
                  {mark.word}
                </span>
                {readOnly ? (
                  <span className="w-2" />
                ) : (
                  <button
                    type="button"
                    onClick={() => props.onRemoveMark(index)}
                    aria-label={`حذف ${MARK_LABELS[mark.kind]} عن كلمة ${mark.word}`}
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container hover:text-error ${FOCUS}`}
                  >
                    <Icon name="close" className="text-[18px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <dl className="rounded-xl bg-surface-container p-3 font-body-md text-sm">
        <BreakdownLine label="إلغاء" value={formatDeduction(hifz.cancelledPenalty)} />
        <BreakdownLine label="فتح" value={formatDeduction(hifz.fathPenalty)} />
        <BreakdownLine label="تنبيه" value={formatDeduction(hifz.tanbihPenalty)} />
        <BreakdownLine label="تلعثم" value={formatDeduction(hifz.talathumPenalty)} />
        <div className="my-2 h-px bg-outline-variant" />
        <BreakdownLine
          strong
          label="نقاط هذا السؤال"
          value={`${formatScore(hifz.score)} / ${formatScore(hifz.pointsPerQuestion)}`}
        />
      </dl>

      {readOnly ? (
        <LockedNote />
      ) : (
        <>
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="min-h-[48px] flex-1"
              disabled={busy}
              loading={props.savingDraft}
              onClick={props.onSaveDraft}
            >
              حفظ كمسودّة
            </Button>
            <Button
              className="min-h-[48px] flex-[1.4]"
              disabled={busy}
              loading={props.confirming}
              onClick={props.onConfirm}
            >
              {props.hasNext ? "اعتماد والتالي" : "اعتماد التقييم"}
            </Button>
          </div>
          <p className="font-body-md text-xs leading-relaxed text-on-surface-variant">
            معايير التجويد والصوت العامّة تُقيَّم بعد آخر سؤال، مع اعتماد النتيجة
            النهائية.
          </p>
        </>
      )}
    </>
  );
}

// ─────────────────────────── final (عامّة) ───────────────────────────

function FinalPanel({
  criteria,
  scoring,
  totalQuestions,
  readOnly,
  busy,
  savingDraft,
  finalizing,
  onSaveDraft,
  onFinalize,
}: {
  criteria: DirectCriterion[];
  scoring: ScoringState;
  totalQuestions: number;
  readOnly: boolean;
  busy: boolean;
  savingDraft: boolean;
  finalizing: boolean;
  onSaveDraft: () => void;
  onFinalize: () => void;
}) {
  const canFinalize = scoring.allQuestionsConfirmed && scoring.allCriteriaScored;

  return (
    <>
      <div>
        <h2 className="font-headline-md text-lg text-on-surface">المعايير العامّة</h2>
        <p className="font-body-md text-xs text-on-surface-variant">
          التجويد والصوت، تُقيَّم مرّة واحدة بعد آخر سؤال
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {criteria.map((criterion) => (
          <CriterionRow
            key={criterion.id}
            criterion={criterion}
            value={scoring.criteria[criterion.id]}
            disabled={readOnly}
            onChange={(v) => scoring.setCriterion(criterion.id, v)}
          />
        ))}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="font-body-md text-sm font-semibold text-on-surface">
          ملاحظات المحكّم
        </span>
        <Textarea
          rows={3}
          value={scoring.notes}
          disabled={readOnly}
          onChange={(e) => scoring.setNotes(e.target.value)}
          placeholder="أضف ملاحظة (اختياري)"
        />
      </label>

      <dl className="rounded-xl bg-surface-container p-3 font-body-md text-sm">
        <BreakdownLine
          label="الحفظ"
          value={`${formatScore(scoring.score.hifz.score)} / ${formatScore(
            scoring.score.maxTotal -
              criteria.reduce((sum, c) => sum + c.maxPoints, 0),
          )}`}
        />
        <BreakdownLine
          label="المعايير العامّة"
          value={`${formatScore(scoring.score.directTotal)} / ${formatScore(
            criteria.reduce((sum, c) => sum + c.maxPoints, 0),
          )}`}
        />
        <div className="my-2 h-px bg-outline-variant" />
        <BreakdownLine
          strong
          label="المجموع النهائي"
          value={`${formatScore(scoring.score.total)} / ${formatScore(scoring.score.maxTotal)}`}
        />
      </dl>

      {readOnly ? (
        <LockedNote />
      ) : (
        <>
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="min-h-[48px] flex-1"
              disabled={busy}
              loading={savingDraft}
              onClick={onSaveDraft}
            >
              حفظ كمسودّة
            </Button>
            <Button
              className="min-h-[48px] flex-[1.4]"
              icon="verified"
              disabled={busy || !canFinalize}
              loading={finalizing}
              onClick={onFinalize}
            >
              اعتماد النتيجة النهائية
            </Button>
          </div>
          {!canFinalize ? (
            <p className="font-body-md text-xs leading-relaxed text-on-surface-variant">
              {!scoring.allQuestionsConfirmed
                ? `أكّد تقييم كل الأسئلة أولًا (${toDisplayDigits(scoring.confirmed.size)}/${toDisplayDigits(totalQuestions)}).`
                : "قيّم كل المعايير العامّة أولًا."}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}

function CriterionRow({
  criterion,
  value,
  disabled,
  onChange,
}: {
  criterion: DirectCriterion;
  value: number | undefined;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const unset = value == null;
  const shown = value ?? 0;
  const id = `criterion-${criterion.id}`;
  // The band the current value falls in — the guidance to surface.
  const activeBand = unset
    ? undefined
    : criterion.bands.find((b) => shown >= b.minPoints && shown <= b.maxPoints);

  const commit = (raw: number) => {
    if (Number.isNaN(raw)) return;
    const clamped = Math.min(criterion.maxPoints, Math.max(0, raw));
    onChange(Math.round(clamped * 100) / 100);
  };

  return (
    <div className="rounded-xl border border-outline-variant p-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0">
          <span className="block font-body-md text-base font-semibold text-on-surface">
            {criterion.labelAr}
          </span>
          <span className="block font-body-md text-xs text-on-surface-variant">
            {unset ? "لم تُقيَّم بعد" : null}
            {unset && criterion.scaleLabelAr ? "، " : null}
            {criterion.scaleLabelAr}
          </span>
        </label>
        <div className="flex shrink-0 items-center gap-1.5 font-body-md tabular-nums text-on-surface">
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={criterion.maxPoints}
            step={0.25}
            value={unset ? "" : shown}
            disabled={disabled}
            onChange={(e) => commit(e.target.valueAsNumber)}
            aria-label={`${criterion.labelAr}: القيمة`}
            placeholder="—"
            dir="ltr"
            className={`h-11 w-20 rounded-lg border border-outline bg-surface-container-lowest px-2 text-center text-base font-semibold disabled:opacity-60 ${FOCUS}`}
          />
          <span className="text-sm text-on-surface-variant">
            / {toDisplayDigits(criterion.maxPoints)}
          </span>
        </div>
      </div>

      <input
        id={id}
        type="range"
        min={0}
        max={criterion.maxPoints}
        step={0.25}
        value={shown}
        disabled={disabled}
        onChange={(e) => commit(e.target.valueAsNumber)}
        // A click on the untouched thumb must still record a deliberate 0.
        onPointerUp={(e) => commit(e.currentTarget.valueAsNumber)}
        onKeyUp={(e) => commit(e.currentTarget.valueAsNumber)}
        className={`mt-2 h-11 w-full cursor-pointer accent-primary disabled:cursor-default ${unset ? "opacity-60" : ""}`}
      />

      {activeBand ? (
        <p className="mt-1 rounded-lg bg-surface-container p-2 font-body-md text-xs leading-relaxed text-on-surface-variant">
          <span className="font-semibold tabular-nums text-on-surface">
            {formatScore(activeBand.minPoints)}–{formatScore(activeBand.maxPoints)}:
          </span>{" "}
          {activeBand.descriptionAr}
        </p>
      ) : null}
    </div>
  );
}

// ─────────────────────────── small parts ───────────────────────────

/**
 * The menu that opens on a tapped word: pick the error to pin to it, or take
 * off one already pinned there. Anchored to the word, kept inside the screen.
 */
function WordMenu({
  tap,
  weights,
  cancelled,
  marks,
  onPick,
  onRemove,
  onClose,
}: {
  tap: WordTap;
  weights: PenaltyWeights;
  cancelled: boolean;
  marks: ErrorMark[];
  onPick: (kind: TallyKey) => void;
  onRemove: (index: number) => void;
  onClose: () => void;
}) {
  const WIDTH = 248;
  const here = marks
    .map((mark, index) => ({ mark, index }))
    .filter(
      ({ mark }) => mark.verseId === tap.verseId && mark.wordIndex === tap.wordIndex,
    );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    // The menu is pinned to where the word was; once the page moves, drop it.
    // A few pixels of drift (a finger still settling) must not dismiss it.
    const openedAt = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - openedAt) > 32) onClose();
    };
    const onResize = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  const height = 196 + here.length * 44;
  const left = Math.min(
    Math.max(8, tap.rect.left + tap.rect.width / 2 - WIDTH / 2),
    window.innerWidth - WIDTH - 8,
  );
  const below = tap.rect.bottom + 8;
  const top =
    below + height > window.innerHeight
      ? Math.max(8, tap.rect.top - height - 8)
      : below;

  return (
    <>
      <div className="fixed inset-0 z-[60]" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label={`تسجيل خطأ على كلمة ${tap.word}`}
        dir="rtl"
        style={{ top, left, width: WIDTH }}
        className="fixed z-[61] overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-xl"
      >
        <p className="border-b border-outline-variant bg-surface-container px-3 py-2 text-center font-mushaf text-2xl leading-relaxed text-on-surface">
          {tap.word}
        </p>
        {cancelled ? (
          <p className="p-3 font-body-md text-sm leading-6 text-on-surface-variant">
            هذا السؤال ملغى، فلا تُسجَّل عليه أخطاء. ألغِ «ملغى» أولًا.
          </p>
        ) : (
          <ul>
            {PENALTY_ROWS.map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  autoFocus={row.key === "talathum"}
                  onClick={() => onPick(row.key)}
                  className={`flex min-h-[48px] w-full items-center gap-3 px-3 text-start hover:bg-surface-container ${FOCUS}`}
                >
                  <span className={`h-3 w-3 shrink-0 rounded-full ${MARK_DOT[row.key]}`} aria-hidden />
                  <span className="flex-1 font-body-md text-base font-semibold text-on-surface">
                    {row.label}
                  </span>
                  <span className="font-body-md text-xs tabular-nums text-on-surface-variant">
                    {formatDeduction(weights[row.weightKey])}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {here.length > 0 ? (
          <ul className="border-t border-outline-variant">
            {here.map(({ mark, index }) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => onRemove(index)}
                  className={`flex min-h-[44px] w-full items-center gap-3 px-3 text-start font-body-md text-sm text-error hover:bg-error-container/40 ${FOCUS}`}
                >
                  <Icon name="delete" className="text-[18px]" />
                  حذف «{MARK_LABELS[mark.kind]}» عن هذه الكلمة
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}

function Stepper({
  label,
  value,
  min = 0,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  /** Errors pinned to words: the counter cannot go under them. */
  min?: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const button = `flex h-12 w-12 items-center justify-center rounded-full border border-outline text-on-surface transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent ${FOCUS}`;
  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        className={button}
        disabled={disabled || value <= min}
        title={min > 0 && value <= min ? "احذف الخطأ من الكلمة المعلَّمة في المصحف" : undefined}
        onClick={() => onChange(value - 1)}
        aria-label={`إنقاص ${label}`}
      >
        <Icon name="remove" />
      </button>
      <output
        className="w-9 text-center font-headline-md text-2xl tabular-nums text-on-surface"
        aria-label={`عدد ${label}`}
      >
        {toDisplayDigits(value)}
      </output>
      <button
        type="button"
        className={`${button} border-primary bg-primary text-on-primary hover:bg-primary-container disabled:hover:bg-primary`}
        disabled={disabled}
        onClick={() => onChange(value + 1)}
        aria-label={`زيادة ${label}`}
      >
        <Icon name="add" />
      </button>
    </div>
  );
}

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <span className="relative inline-flex h-11 w-16 shrink-0 items-center">
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span
        className={[
          "h-8 w-16 rounded-pill transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-50",
          checked ? "bg-error" : "bg-outline-variant",
        ].join(" ")}
      />
      <span
        className={[
          "pointer-events-none absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-pill bg-white transition-[inset-inline-start]",
          checked ? "start-9" : "start-1",
        ].join(" ")}
      />
    </span>
  );
}

function BreakdownLine({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={[
        "flex items-center justify-between gap-3 py-0.5",
        strong ? "font-semibold text-on-surface" : "text-on-surface-variant",
      ].join(" ")}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums" dir="ltr">
        {value}
      </dd>
    </div>
  );
}

function LockedNote() {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-surface-container p-3 font-body-md text-sm text-on-surface-variant">
      <Icon name="lock" className="text-[18px]" />
      نتيجة معتمدة، للعرض فقط.
    </p>
  );
}

function NavButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: string;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest disabled:opacity-40 ${FOCUS}`}
    >
      <Icon name={icon} />
    </button>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={[
        "min-h-[44px] flex-1 rounded-full px-3 font-body-md text-sm font-semibold transition-colors",
        FOCUS,
        active
          ? "bg-primary text-on-primary"
          : "text-on-surface-variant hover:bg-surface-container",
      ].join(" ")}
    >
      {children}
    </button>
  );
}
