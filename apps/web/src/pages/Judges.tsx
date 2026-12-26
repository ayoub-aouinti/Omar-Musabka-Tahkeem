import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toDisplayDigits } from "@tahkeem/shared";
import {
  useAccessCard,
  useCompetitions,
  useCreateJudge,
  useDeleteJudge,
  useGrantAccess,
  useJudgeStats,
  useJudges,
  useRevokeAccess,
  useUpdateAccess,
  useUpdateJudge,
} from "../hooks";
import { useSelectedCompetition } from "../lib/competitionContext";
import { useOrg } from "../lib/orgContext";
import { useDebounce } from "../lib/useDebounce";
import { apiErrorMessage } from "../lib/api";
import {
  fileSafe,
  formatCardExpiry,
  renderCardPng,
  saveBlob,
} from "../lib/judgeCard";
import { GENDER_LABELS } from "../lib/labels";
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
  Spinner,
} from "../components/ui";
import type { AccessGrant, Gender, Judge, JudgeExtraField } from "../types";

const DURATIONS = [
  { hours: 4, label: "4 ساعات" },
  { hours: 8, label: "8 ساعات" },
  { hours: 24, label: "24 ساعة" },
];

const formatExpiry = formatCardExpiry;

/**
 * The card the admin hands to the judge, rendered as a direct child of <body>
 * so that `@media print` can hide the rest of the app with plain `display`.
 * Printing it from inside the modal put it under a clipped, scrollable, fixed
 * ancestor and Chrome emitted a blank page.
 */
function PrintSheet({
  judgeName,
  competitionName,
  qrDataUrl,
  accessCode,
  displayCode,
  expiresAt,
}: {
  judgeName: string;
  competitionName: string;
  qrDataUrl: string;
  accessCode: string;
  displayCode: string;
  expiresAt: string;
}) {
  const { current } = useOrg();
  return createPortal(
    <div className="print-only">
      <div
        dir="rtl"
        style={{
          textAlign: "center",
          fontFamily: "Amiri, serif",
          color: "#1b1c1c",
        }}
      >
        {current?.logo ? (
          <img
            src={current.logo}
            alt=""
            style={{ width: "22mm", height: "22mm", objectFit: "contain" }}
          />
        ) : null}
        <p style={{ fontSize: "12pt", margin: "2mm 0 0" }}>
          {[current?.name, current?.location].filter(Boolean).join(" — ")}
        </p>
        <p style={{ fontSize: "10pt", margin: "1mm 0 6mm", color: "#5f5e5e" }}>
          {competitionName} — بطاقة دخول المحكّم
        </p>

        <p style={{ fontSize: "18pt", fontWeight: 700, margin: "0 0 4mm" }}>
          {judgeName}
        </p>

        {/* A data-URI PNG: prints without "background graphics" being enabled. */}
        <img
          src={qrDataUrl}
          alt={`رمز دخول ${judgeName}`}
          style={{ width: "70mm", height: "70mm" }}
        />

        <p style={{ fontSize: "10pt", margin: "4mm 0 1mm", color: "#5f5e5e" }}>
          أو أدخل رمز التحقّق يدويًا
        </p>
        <p
          dir="ltr"
          style={{
            fontSize: "26pt",
            fontWeight: 700,
            letterSpacing: "0.15em",
            color: current?.theme?.primary ?? "#24389c",
            margin: 0,
            fontFamily: "'Work Sans', monospace",
          }}
        >
          {accessCode}
        </p>

        <p style={{ fontSize: "10pt", marginTop: "3mm" }}>
          صالح حتى {formatExpiry(expiresAt)}
        </p>
        <p style={{ fontSize: "9pt", marginTop: "2mm", color: "#5f5e5e" }}>
          مرجع البطاقة: {displayCode}
        </p>
        <p style={{ fontSize: "9pt", marginTop: "5mm", color: "#5f5e5e" }}>
          صالح لعدّة دخول حتّى تاريخ الانتهاء — بالمسح أو بالرمز. لا تشاركه مع
          أحد.
        </p>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The backend already only returns un-revoked, un-expired sessions here, so
 * any entry means the judge has a live, reusable card — `consumedAt` is just
 * the last-login timestamp, not a terminal state.
 */
function sessionState(judge: Judge): {
  label: string;
  className: string;
} {
  if (judge.accessSessions.length > 0) {
    return {
      label: "جلسة نشطة",
      className: "bg-primary-container text-on-primary",
    };
  }
  return {
    label: "لا توجد جلسة",
    className: "bg-surface-container-highest text-on-surface-variant",
  };
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="font-label-md text-xs text-on-surface-variant">{label}</p>
      <p className="mt-1 font-headline-lg text-2xl text-on-surface">
        {toDisplayDigits(value)}
      </p>
    </Card>
  );
}

/* ------------------------ new / edit judge modal -------------------------- */

type FieldDraft = JudgeExtraField & { key: number };
let draftKey = 0;

function draftOf(judge: Judge | null) {
  return {
    fullName: judge?.fullName ?? "",
    gender: (judge?.gender ?? "MALE") as Gender,
    residence: judge?.residence ?? "",
    externalNo: judge?.externalNo != null ? String(judge.externalNo) : "",
    extraFields: (judge?.extraFields ?? []).map(
      (f): FieldDraft => ({ ...f, key: ++draftKey }),
    ),
  };
}

/**
 * Create a judge, or edit one (`judge` set). Beyond the fixed fields, the
 * association can add its own (phone, speciality…) and remove them again.
 */
function JudgeFormModal({
  judge,
  knownLabels,
  onClose,
}: {
  judge: Judge | null;
  /** Field names already used for other judges, offered as suggestions. */
  knownLabels: string[];
  onClose: () => void;
}) {
  const create = useCreateJudge();
  const update = useUpdateJudge();
  const [form, setForm] = useState(() => draftOf(judge));
  const [error, setError] = useState<string | null>(null);
  const saving = create.isPending || update.isPending;

  const setField = (key: number, patch: Partial<JudgeExtraField>) =>
    setForm((f) => ({
      ...f,
      extraFields: f.extraFields.map((x) => (x.key === key ? { ...x, ...patch } : x)),
    }));

  const unnamed = form.extraFields.some((f) => !f.label.trim() && f.value.trim());

  async function submit() {
    setError(null);
    const extraFields = form.extraFields
      .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
      .filter((f) => f.label);
    try {
      if (judge) {
        await update.mutateAsync({
          id: judge.id,
          payload: {
            fullName: form.fullName.trim(),
            gender: form.gender,
            residence: form.residence.trim() || null,
            externalNo: form.externalNo ? Number(form.externalNo) : null,
            extraFields,
          },
        });
      } else {
        await create.mutateAsync({
          fullName: form.fullName.trim(),
          gender: form.gender,
          residence: form.residence.trim() || undefined,
          externalNo: form.externalNo ? Number(form.externalNo) : undefined,
          extraFields,
        });
      }
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={judge ? "تعديل بيانات المحكّم" : "محكّم جديد"}
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <Banner tone="error" onDismiss={() => setError(null)}>
            {error}
          </Banner>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label className="font-label-md text-sm text-on-surface-variant">
            الاسم الكامل
          </label>
          <Input
            value={form.fullName}
            onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="font-label-md text-sm text-on-surface-variant">
              الجنس
            </label>
            <Select
              value={form.gender}
              onChange={(e) =>
                setForm((f) => ({ ...f, gender: e.target.value as Gender }))
              }
            >
              <option value="MALE">{GENDER_LABELS.MALE}</option>
              <option value="FEMALE">{GENDER_LABELS.FEMALE}</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="font-label-md text-sm text-on-surface-variant">
              الرقم (اختياري)
            </label>
            <Input
              type="number"
              value={form.externalNo}
              onChange={(e) =>
                setForm((f) => ({ ...f, externalNo: e.target.value }))
              }
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="font-label-md text-sm text-on-surface-variant">
            مكان الإقامة (اختياري)
          </label>
          <Input
            value={form.residence}
            onChange={(e) =>
              setForm((f) => ({ ...f, residence: e.target.value }))
            }
          />
        </div>

        <div className="flex flex-col gap-2 border-t border-outline-variant pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label-md text-sm text-on-surface-variant">
              خانات إضافية
            </span>
            <Button
              variant="outline"
              icon="add"
              disabled={form.extraFields.length >= 20}
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  extraFields: [
                    ...f.extraFields,
                    { key: ++draftKey, label: "", value: "" },
                  ],
                }))
              }
            >
              إضافة خانة
            </Button>
          </div>
          {form.extraFields.length === 0 ? (
            <p className="font-body-md text-xs leading-6 text-on-surface-variant">
              أضف ما تحتاجه الجمعية من بيانات: الهاتف، الاختصاص، الإجازة…
            </p>
          ) : (
            form.extraFields.map((field) => (
              <div key={field.key} className="flex items-center gap-2">
                <Input
                  value={field.label}
                  list="judge-field-labels"
                  maxLength={60}
                  placeholder="اسم الخانة"
                  aria-label="اسم الخانة"
                  className="w-2/5 min-w-0"
                  onChange={(e) => setField(field.key, { label: e.target.value })}
                />
                <Input
                  value={field.value}
                  maxLength={300}
                  placeholder="القيمة"
                  aria-label={`قيمة ${field.label || "الخانة"}`}
                  className="min-w-0 flex-1"
                  onChange={(e) => setField(field.key, { value: e.target.value })}
                />
                <button
                  type="button"
                  aria-label={`حذف خانة ${field.label}`}
                  title="حذف الخانة"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      extraFields: f.extraFields.filter((x) => x.key !== field.key),
                    }))
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container hover:text-error"
                >
                  <Icon name="delete" className="text-[20px]" />
                </button>
              </div>
            ))
          )}
          <datalist id="judge-field-labels">
            {knownLabels.map((label) => (
              <option key={label} value={label} />
            ))}
          </datalist>
          {unnamed ? (
            <p className="font-body-md text-xs text-error">
              سمِّ كل خانة لها قيمة، وإلا لن تُحفظ.
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            icon="save"
            loading={saving}
            disabled={form.fullName.trim().length < 2 || unnamed}
            onClick={submit}
          >
            حفظ
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------ the card ---------------------------------- */

/**
 * A judge's card with everything that can be done to it: print, download as an
 * image, or change how long it lasts. Used right after issuing a card and when
 * reopening a saved one.
 */
function CardPanel({
  card,
  onCard,
  onDone,
}: {
  card: AccessGrant;
  onCard: (card: AccessGrant) => void;
  onDone: () => void;
}) {
  const { current } = useOrg();
  const update = useUpdateAccess();
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );

  async function download() {
    setDownloading(true);
    setMessage(null);
    try {
      const blob = await renderCardPng(card, current);
      saveBlob(blob, `${fileSafe(`بطاقة ${card.judgeName}`)}.png`);
    } catch (err) {
      setMessage({ tone: "error", text: apiErrorMessage(err, "تعذّر تحميل البطاقة") });
    } finally {
      setDownloading(false);
    }
  }

  async function setDuration(hours: number) {
    setMessage(null);
    try {
      onCard(await update.mutateAsync({ accessId: card.id, hours }));
      setMessage({
        tone: "success",
        text: "حُدّثت مدّة الصلاحية. إن كان المحكّم داخلًا الآن فليُعد الدخول بالبطاقة نفسها ليستفيد من التمديد.",
      });
    } catch (err) {
      setMessage({ tone: "error", text: apiErrorMessage(err) });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-3 rounded-xl border border-outline-variant p-6">
        <p className="font-headline-md text-lg text-on-surface">{card.judgeName}</p>
        <p className="-mt-2 text-center font-body-md text-xs text-on-surface-variant">
          {card.competitionName}
        </p>
        <img src={card.qrDataUrl} alt="رمز الدخول" className="h-56 w-56" />

        <p className="font-label-md text-sm text-on-surface-variant">رمز التحقّق</p>
        <p
          dir="ltr"
          className="tabular select-all font-headline-lg text-3xl tracking-widest text-primary"
        >
          {card.accessCode}
        </p>
        <p className="font-body-md text-xs text-on-surface-variant">
          يُدخله المحكّم يدويًا إذا تعذّر مسح الرمز
        </p>
        {card.joinUrl ? (
          <p className="text-center font-body-md text-xs leading-6 text-on-surface-variant">
            مسح الرمز بكاميرا الهاتف يفتح واجهة التحكيم في المتصفّح مباشرة، دون
            تثبيت أي تطبيق.
          </p>
        ) : null}

        <div className="mt-2 w-full border-t border-outline-variant pt-2 text-center">
          <p className="font-body-md text-xs text-on-surface-variant">
            صالح حتى {formatExpiry(card.expiresAt)} · مرجع {card.displayCode}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-label-md text-sm text-on-surface-variant">
          تغيير مدّة الصلاحية (تُحتسب من الآن)
        </span>
        <div className="flex gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d.hours}
              type="button"
              disabled={update.isPending}
              onClick={() => void setDuration(d.hours)}
              className="min-h-[40px] flex-1 rounded-full border border-outline px-3 font-label-md text-sm text-on-surface transition-colors hover:bg-surface-container disabled:opacity-50"
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {message ? (
        <Banner tone={message.tone} onDismiss={() => setMessage(null)}>
          {message.text}
        </Banner>
      ) : (
        <Banner tone="info">
          البطاقة محفوظة: يمكنك فتحها من جديد من زرّ «عرض البطاقة» ما دامت
          سارية. توليد بطاقة جديدة للمحكّم يُلغي هذه.
        </Banner>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" icon="download" loading={downloading} onClick={download}>
          تحميل صورة
        </Button>
        <Button variant="outline" icon="print" onClick={() => window.print()}>
          طباعة
        </Button>
        <Button icon="check" onClick={onDone}>
          تم
        </Button>
      </div>

      <PrintSheet
        judgeName={card.judgeName}
        competitionName={card.competitionName}
        qrDataUrl={card.qrDataUrl}
        accessCode={card.accessCode}
        displayCode={card.displayCode}
        expiresAt={card.expiresAt}
      />
    </div>
  );
}

/** Reopen a saved card. */
function SavedCardModal({
  accessId,
  onClose,
}: {
  accessId: string | null;
  onClose: () => void;
}) {
  const query = useAccessCard(accessId ?? undefined);
  const [card, setCard] = useState<AccessGrant | null>(null);
  const shown = card && card.id === accessId ? card : (query.data ?? null);

  return (
    <Modal
      open={accessId !== null}
      onClose={onClose}
      title="بطاقة المحكّم"
      className="max-w-md"
    >
      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner className="h-8 w-8 text-primary" />
        </div>
      ) : query.isError || !shown ? (
        <div className="flex flex-col gap-4">
          <Banner tone="error">
            {apiErrorMessage(query.error, "تعذّر فتح البطاقة")}
          </Banner>
          <div className="flex justify-end">
            <Button onClick={onClose}>إغلاق</Button>
          </div>
        </div>
      ) : (
        <CardPanel card={shown} onCard={setCard} onDone={onClose} />
      )}
    </Modal>
  );
}

/* --------------------------- access modal --------------------------------- */

function AccessModal({
  judge,
  onClose,
}: {
  judge: Judge | null;
  onClose: () => void;
}) {
  const competitions = useCompetitions();
  const { selectedId } = useSelectedCompetition();
  const grant = useGrantAccess();
  const [competitionId, setCompetitionId] = useState(selectedId ?? "");
  const [hours, setHours] = useState(8);
  const [result, setResult] = useState<AccessGrant | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setResult(null);
    setError(null);
    onClose();
  }

  async function submit() {
    if (!judge) return;
    setError(null);
    const compId = competitionId || selectedId || "";
    if (!compId) {
      setError("اختر مسابقة");
      return;
    }
    try {
      const granted = await grant.mutateAsync({
        judgeId: judge.id,
        competitionId: compId,
        hours,
      });
      setResult(granted);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <Modal
      open={judge !== null}
      onClose={reset}
      title={result ? "بطاقة المحكّم" : `توليد بطاقة دخول — ${judge?.fullName ?? ""}`}
      className="max-w-md"
    >
      {result ? (
        <CardPanel card={result} onCard={setResult} onDone={reset} />
      ) : (
        <div className="flex flex-col gap-4">
          {error ? (
            <Banner tone="error" onDismiss={() => setError(null)}>
              {error}
            </Banner>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <label className="font-label-md text-sm text-on-surface-variant">
              المسابقة
            </label>
            <Select
              value={competitionId}
              onChange={(e) => setCompetitionId(e.target.value)}
            >
              <option value="">— اختر —</option>
              {competitions.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="font-label-md text-sm text-on-surface-variant">
              مدّة الصلاحية
            </label>
            <div className="flex gap-2">
              {DURATIONS.map((d) => (
                <button
                  key={d.hours}
                  type="button"
                  onClick={() => setHours(d.hours)}
                  className={[
                    "flex-1 rounded-full border px-3 py-2 font-label-md text-sm transition-colors",
                    hours === d.hours
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline text-on-surface hover:bg-surface-container",
                  ].join(" ")}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={reset}>
              إلغاء
            </Button>
            <Button icon="qr_code_2" loading={grant.isPending} onClick={submit}>
              توليد البطاقة
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------ page -------------------------------------- */

export function JudgesPage() {
  const { selectedId } = useSelectedCompetition();
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search);
  const judges = useJudges(debounced);
  const stats = useJudgeStats(selectedId ?? undefined);
  const revoke = useRevokeAccess();
  const del = useDeleteJudge();

  // `null` = closed, "new" = creating, otherwise the judge being edited.
  const [formFor, setFormFor] = useState<Judge | "new" | null>(null);
  const knownLabels = useMemo(
    () => [
      ...new Set(
        (judges.data ?? []).flatMap((j) =>
          (j.extraFields ?? []).map((f) => f.label),
        ),
      ),
    ],
    [judges.data],
  );
  const [accessJudge, setAccessJudge] = useState<Judge | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function revokeActive(judge: Judge) {
    const active = judge.accessSessions[0];
    if (!active) return;
    setError(null);
    try {
      await revoke.mutateAsync(active.id);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function removeJudge(judge: Judge) {
    setError(null);
    try {
      await del.mutateAsync(judge.id);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline-lg text-3xl text-on-surface">المحكّمون</h1>
          <p className="mt-1 font-body-md text-sm text-on-surface-variant">
            إدارة المحكّمين وتوليد حسابات الدخول المؤقّتة
          </p>
        </div>
        <Button icon="person_add" onClick={() => setFormFor("new")}>
          محكّم جديد
        </Button>
      </header>

      <div className="grid grid-cols-3 gap-gutter-md">
        <StatCard label="إجمالي المحكّمين" value={stats.data?.totalJudges ?? 0} />
        <StatCard label="جلسات نشطة" value={stats.data?.activeSessions ?? 0} />
        <StatCard
          label="جلسات منتهية"
          value={stats.data?.expiredSessions ?? 0}
        />
      </div>

      {error ? (
        <Banner tone="error" onDismiss={() => setError(null)}>
          {error}
        </Banner>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-outline-variant p-4">
          <div className="relative max-w-sm">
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
        </div>

        {judges.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : judges.isError ? (
          <ErrorState
            message={apiErrorMessage(judges.error)}
            onRetry={() => judges.refetch()}
          />
        ) : !judges.data || judges.data.length === 0 ? (
          <EmptyState
            icon="gavel"
            title="لا يوجد محكّمون"
            hint="أضف محكّمًا جديدًا للبدء."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-start font-label-md text-xs text-on-surface-variant">
                  <th className="px-4 py-3 text-start font-medium">الاسم</th>
                  <th className="px-4 py-3 text-start font-medium">الجنس</th>
                  <th className="px-4 py-3 text-start font-medium">الإقامة</th>
                  <th className="px-4 py-3 text-start font-medium">الجلسات</th>
                  <th className="px-4 py-3 text-start font-medium">الحالة</th>
                  <th className="px-4 py-3 text-end font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {judges.data.map((judge) => {
                  const state = sessionState(judge);
                  const hasActive = state.label === "جلسة نشطة";
                  return (
                    <tr
                      key={judge.id}
                      className="border-b border-outline-variant/60"
                    >
                      <td className="px-4 py-3 font-body-md text-sm font-medium text-on-surface">
                        {judge.fullName}
                        {(judge.extraFields ?? []).length > 0 ? (
                          <span className="mt-0.5 block font-body-md text-xs font-normal leading-5 text-on-surface-variant">
                            {judge.extraFields
                              .map((f) => (f.value ? `${f.label}: ${f.value}` : f.label))
                              .join("، ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                        {GENDER_LABELS[judge.gender]}
                      </td>
                      <td className="px-4 py-3 font-body-md text-sm text-on-surface-variant">
                        {judge.residence ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-body-md text-sm text-on-surface">
                        {toDisplayDigits(judge._count.judgingSessions)}
                      </td>
                      <td className="px-4 py-3">
                        <Chip className={state.className}>{state.label}</Chip>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {hasActive ? (
                            <Button
                              variant="primary"
                              icon="badge"
                              onClick={() => setCardId(judge.accessSessions[0].id)}
                            >
                              عرض البطاقة
                            </Button>
                          ) : null}
                          <Button
                            variant={hasActive ? "outline" : "primary"}
                            icon="qr_code_2"
                            onClick={() => setAccessJudge(judge)}
                          >
                            {hasActive ? "بطاقة جديدة" : "توليد بطاقة دخول"}
                          </Button>
                          {hasActive ? (
                            <Button
                              variant="outline"
                              icon="block"
                              loading={revoke.isPending}
                              onClick={() => revokeActive(judge)}
                            >
                              إلغاء البطاقة
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            icon="edit"
                            onClick={() => setFormFor(judge)}
                          >
                            تعديل
                          </Button>
                          <Button
                            variant="ghost"
                            icon="delete"
                            onClick={() => removeJudge(judge)}
                          >
                            حذف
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

      {formFor ? (
        <JudgeFormModal
          key={formFor === "new" ? "new" : formFor.id}
          judge={formFor === "new" ? null : formFor}
          knownLabels={knownLabels}
          onClose={() => setFormFor(null)}
        />
      ) : null}
      <AccessModal judge={accessJudge} onClose={() => setAccessJudge(null)} />
      <SavedCardModal accessId={cardId} onClose={() => setCardId(null)} />
    </div>
  );
}
