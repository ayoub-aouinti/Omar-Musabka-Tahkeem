import { GENDER_LABELS } from "./labels";
import { resolveTheme } from "./theme";
import type { CandidateReport, CandidateReportMark, Organization } from "../types";

type Org = Pick<Organization, "name" | "logo" | "theme" | "location"> | null;

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const num = (value: number) => value.toFixed(2);

function duration(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes < 60) return `${minutes} د`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} س` : `${Math.floor(minutes / 60)} س ${rest} د`;
}

/**
 * The print stylesheet. The sheet is printed from its own document (an iframe)
 * so none of the app's screen styles — flex shells, Tailwind resets, fixed
 * overlays — can reach it; everything here is sized for A4 paper.
 */
function styles(primary: string): string {
  return `
@page { size: A4 portrait; margin: 12mm 13mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body {
  font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
  font-size: 10.5pt; line-height: 1.5; color: #1b1c1c;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.head { display: table; width: 100%; border-bottom: 1.2pt solid ${primary}; padding-bottom: 3mm; }
.head > div { display: table-cell; vertical-align: middle; }
.head .logo { width: 24mm; }
.head .logo img { display: block; width: 21mm; height: 21mm; object-fit: contain; }
.head .titles { text-align: center; }
.org { font-size: 15pt; font-weight: 700; color: ${primary}; margin: 0; }
.place { font-size: 9pt; color: #5f6368; margin: 0; }
.comp { font-size: 12pt; font-weight: 600; margin: 1mm 0 0; }
.doc { text-align: center; font-size: 10pt; color: #5f6368; margin: 3mm 0 0; letter-spacing: 0; }
.who { margin: 3mm 0 4mm; border: 0.6pt solid #d0d5dd; border-radius: 2mm; padding: 3mm 4mm; }
.name { font-size: 16pt; font-weight: 700; margin: 0 0 1.5mm; }
.facts { display: table; width: 100%; }
.facts > div { display: table-cell; width: 25%; vertical-align: top; }
.facts small { display: block; font-size: 8pt; color: #5f6368; }
.facts b { font-weight: 600; font-size: 10.5pt; }
.judges { margin: 2mm 0 0; font-size: 9pt; color: #44474e; }
h2 { font-size: 10.5pt; font-weight: 700; color: ${primary}; margin: 4mm 0 1.5mm; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; break-inside: avoid; }
th, td { border: 0.6pt solid #d0d5dd; padding: 1.6mm 3mm; text-align: right; }
th { background: ${primary}; color: #fff; font-weight: 600; font-size: 9.5pt; }
tbody tr:nth-child(even) td { background: #f5f6fa; }
.n { width: 10mm; text-align: center; }
.s { width: 34mm; text-align: center; white-space: nowrap; }
.s span { color: #5f6368; }
tfoot td { font-weight: 700; background: #eef0f6; }
.notes p { margin: 0 0 1.5mm; border: 0.6pt solid #d0d5dd; border-radius: 1.5mm; padding: 1.6mm 3mm; font-size: 9.5pt; break-inside: avoid; }
.final { display: table; width: 100%; margin-top: 5mm; border: 1.2pt solid ${primary}; break-inside: avoid; }
.final > div { display: table-cell; vertical-align: middle; padding: 3mm 4mm; }
.final .label { font-size: 11pt; font-weight: 600; }
.final .total { text-align: center; width: 45mm; border-inline-start: 0.6pt solid #d0d5dd; }
.final .total small { display: block; font-size: 8pt; color: #5f6368; }
.final .total b { font-size: 13pt; }
.final .on20 { text-align: center; width: 45mm; background: ${primary}; color: #fff; }
.final .on20 small { display: block; font-size: 8pt; opacity: 0.85; }
.final .on20 b { font-size: 17pt; }
.pending { color: #5f6368; font-size: 9.5pt; }
.marks { margin: 1mm 0 0; font-size: 8.5pt; color: #44474e; line-height: 1.7; }
.marks b { font-weight: 600; }
.marks .talathum { color: #1d4ed8; } .marks .tanbih { color: #b45309; } .marks .fath { color: #b3261e; }
.ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
`;
}

const MARK_NAMES = { talathum: "تلعثم", tanbih: "تنبيه", fath: "فتح" } as const;

/** The errors pinned to words of one question, as a compact line under it. */
function marks(list: CandidateReportMark[] | undefined, showJudge: boolean): string {
  if (!list?.length) return "";
  return `<p class="marks">${list
    .map(
      (m) =>
        `<b class="${m.kind}">${MARK_NAMES[m.kind]}</b>: «${esc(m.word)}» (${esc(m.suraNameAr)}${
          m.ayaNumber != null ? ` ${m.ayaNumber}` : ""
        })${showJudge ? ` — ${esc(m.judge.fullName)}` : ""}`,
    )
    .join(" · ")}</p>`;
}

function sheet(report: CandidateReport, organization: Org): string {
  const { candidate } = report;
  const score = (value: number | null, max: number) =>
    value === null
      ? `<span>—</span>`
      : `<span class="ltr"><b>${num(value)}</b> <span>/ ${num(max)}</span></span>`;

  const hifzTotal = report.questions.every((q) => q.averageScore !== null)
    ? report.questions.reduce((sum, q) => sum + (q.averageScore ?? 0), 0)
    : null;

  const facts: Array<[string, string]> = [
    ["المعرّف", candidate.externalId != null ? String(candidate.externalId) : "—"],
    ["الصنف", candidate.category.labelAr],
    ["الجنس", GENDER_LABELS[candidate.gender]],
    ["الفرع / المحفّظ(ة)", candidate.teacherName || "—"],
  ];

  const judges = report.judges.length
    ? `لجنة التحكيم: ${report.judges
        .map((j) => {
          const time = duration(j.durationMinutes);
          return esc(j.fullName) + (time ? ` (مدّة التقييم: ${esc(time)})` : "");
        })
        .join("، ")}`
    : `<span class="pending">لم يُقيَّم بعد.</span>`;

  return `
<section class="sheet">
  <div class="head">
    <div class="logo">${organization?.logo ? `<img src="${esc(organization.logo)}" alt="">` : ""}</div>
    <div class="titles">
      <p class="org">${esc(organization?.name)}</p>
      ${organization?.location ? `<p class="place">${esc(organization.location)}</p>` : ""}
      <p class="comp">${esc(report.competition.name)}</p>
    </div>
    <div class="logo"></div>
  </div>
  <p class="doc">بطاقة نتيجة المشارك</p>

  <div class="who">
    <p class="name">${esc(candidate.fullName)}</p>
    <div class="facts">
      ${facts.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}
    </div>
    <p class="judges">نطاق الحفظ: ${esc(candidate.scopeRaw)}</p>
    <p class="judges">${judges}</p>
  </div>

  <h2>الحفظ — الأسئلة</h2>
  <table>
    <thead><tr><th class="n">عدد</th><th>الموضع</th><th class="s">النتيجة</th></tr></thead>
    <tbody>
      ${report.questions
        .map(
          (q, i) =>
            `<tr><td class="n">${i + 1}</td><td>${esc(q.label)}${marks(q.marks, report.judgeCount > 1)}</td><td class="s">${score(q.averageScore, q.maxScore)}</td></tr>`,
        )
        .join("")}
    </tbody>
    <tfoot><tr><td class="n"></td><td>مجموع الحفظ</td><td class="s">${score(hifzTotal, report.hifzBase)}</td></tr></tfoot>
  </table>

  <h2>المعايير العامّة للتقييم</h2>
  <table>
    <thead><tr><th class="n">عدد</th><th>المعيار</th><th class="s">النتيجة</th></tr></thead>
    <tbody>
      ${report.criteria
        .map(
          (c, i) =>
            `<tr><td class="n">${i + 1}</td><td>${esc(c.labelAr)}</td><td class="s">${score(c.averageValue, c.maxPoints)}</td></tr>`,
        )
        .join("")}
    </tbody>
  </table>

  ${
    report.notes.length
      ? `<h2>ملاحظات لجنة التحكيم</h2><div class="notes">${report.notes
          .map((n) => `<p><b>${esc(n.judge.fullName)}:</b> ${esc(n.notes)}</p>`)
          .join("")}</div>`
      : ""
  }

  <div class="final">
    <div class="label">النتيجة النهائيّة</div>
    <div class="total"><small>المجموع</small><b class="ltr">${num(report.averageScore)} / ${num(report.maxTotal)}</b></div>
    <div class="on20"><small>العدد من 20</small><b class="ltr">${num(report.finalScoreOn20)} / 20</b></div>
  </div>
</section>`;
}

/** The whole printable document: one A4 page per report. */
export function reportsDocument(reports: CandidateReport[], organization: Org): string {
  const primary = resolveTheme(organization?.theme).primary;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${esc(reports.length === 1 ? `نتيجة ${reports[0].candidate.fullName}` : `النتائج — ${reports[0]?.competition.name ?? ""}`)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap">
<style>${styles(primary)}</style>
</head>
<body>${reports.map((r) => sheet(r, organization)).join("")}</body>
</html>`;
}

/**
 * Print the reports from a hidden iframe: the sheets live in their own
 * document, so the print layout cannot be disturbed by the app around it.
 */
export async function printReports(
  reports: CandidateReport[],
  organization: Org,
): Promise<void> {
  if (reports.length === 0) return;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText =
    "position:fixed;inset-inline-start:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden";
  document.body.appendChild(frame);

  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    throw new Error("تعذّر تحضير الطباعة");
  }
  doc.open();
  doc.write(reportsDocument(reports, organization));
  doc.close();

  // Wait for the font and the logo, but never hang on a slow network.
  const ready = Promise.all([
    doc.fonts?.ready ?? Promise.resolve(),
    ...Array.from(doc.images).map((img) =>
      img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
    ),
    new Promise((resolve) => {
      if (doc.readyState === "complete") resolve(null);
      else win.addEventListener("load", () => resolve(null), { once: true });
    }),
  ]);
  await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, 4000))]);

  const cleanup = () => window.setTimeout(() => frame.remove(), 500);
  win.addEventListener("afterprint", cleanup, { once: true });
  // Some mobile browsers never fire `afterprint`.
  window.setTimeout(() => frame.remove(), 10 * 60 * 1000);
  win.focus();
  win.print();
}
