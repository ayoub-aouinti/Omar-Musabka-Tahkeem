import { fileSafe, saveBlob } from "./judgeCard";
import { logoAsPng } from "./exportCandidates";
import { resolveTheme } from "./theme";
import type { Organization, ResultRow } from "../types";

const COLUMNS: Array<{ header: string; width: number; center?: boolean }> = [
  { header: "الترتيب", width: 10, center: true },
  { header: "المعرّف", width: 11, center: true },
  { header: "الاسم واللقب", width: 34 },
  { header: "الصنف", width: 22, center: true },
  { header: "الفرع / المحفّظ(ة)", width: 30 },
  { header: "عدد المحكّمين", width: 14, center: true },
  { header: "المجموع", width: 13, center: true },
  { header: "من", width: 9, center: true },
  { header: "العدد / 20", width: 13, center: true },
];
const SCORE_COLUMN = 9;
const MEDAL_FILLS = ["FFFDF0C2", "FFECEEF0", "FFF6DFC8"];

/** Rank inside one class: equal scores share a rank (1, 2, 2, 4…). */
function rankRows(rows: ResultRow[]): Array<{ row: ResultRow; rank: number }> {
  const sorted = [...rows].sort(
    (a, b) =>
      b.finalScoreOn20 - a.finalScoreOn20 ||
      a.candidate.fullName.localeCompare(b.candidate.fullName, "ar"),
  );
  let rank = 0;
  return sorted.map((row, index) => {
    if (index === 0 || row.finalScoreOn20 !== sorted[index - 1].finalScoreOn20) {
      rank = index + 1;
    }
    return { row, rank };
  });
}

/**
 * Export the results as a formatted workbook, laid out like the participants
 * export: letterhead with the association's logo and name and the competition's
 * name, one sheet with everyone and one per class. Ranks are per class.
 */
export async function exportResultsXlsx(
  competition: { name: string },
  organization: Pick<Organization, "name" | "logo" | "theme" | "location"> | null,
  results: ResultRow[],
): Promise<number> {
  const { default: ExcelJS } = await import("exceljs");

  const primary = resolveTheme(organization?.theme).primary.slice(1).toUpperCase();
  const logo = organization?.logo ? await logoAsPng(organization.logo) : null;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Tanafos";
  workbook.created = new Date();
  const logoId = logo
    ? workbook.addImage({ base64: logo.base64, extension: "png" })
    : null;

  const line = { style: "thin" as const, color: { argb: "FFD0D5DD" } };
  const border = { top: line, bottom: line, left: line, right: line };
  const last = COLUMNS.length;
  const used = new Set<string>();

  // Group by class, smallest class first; rank inside each class.
  const byClass = new Map<string, { hizbCount: number; rows: ResultRow[] }>();
  for (const row of results) {
    const key = row.candidate.category.labelAr;
    const entry = byClass.get(key) ?? {
      hizbCount: row.candidate.category.hizbCount,
      rows: [],
    };
    entry.rows.push(row);
    byClass.set(key, entry);
  }
  const classes = [...byClass.entries()]
    .sort((a, b) => a[1].hizbCount - b[1].hizbCount)
    .map(([label, entry]) => ({ label, ranked: rankRows(entry.rows) }));

  function addSheet(
    title: string,
    subtitle: string,
    rows: Array<{ row: ResultRow; rank: number }>,
  ) {
    let name = title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || "ورقة";
    while (used.has(name)) name = `${name.slice(0, 28)} ·`;
    used.add(name);

    const sheet = workbook.addWorksheet(name, {
      views: [{ rightToLeft: true, state: "frozen", ySplit: 6 }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
      },
    });
    sheet.columns = COLUMNS.map((c) => ({ width: c.width }));

    const heading = (row: number, text: string, size: number, bold: boolean, color: string) => {
      sheet.mergeCells(row, 1, row, last);
      const cell = sheet.getCell(row, 1);
      cell.value = text;
      cell.font = { name: "Arial", size, bold, color: { argb: color } };
      cell.alignment = { horizontal: "center", vertical: "middle", readingOrder: "rtl" };
    };
    heading(1, organization?.name ?? "", 18, true, `FF${primary}`);
    heading(2, organization?.location ?? "", 11, false, "FF667085");
    heading(3, competition.name, 14, true, "FF101828");
    heading(4, `${subtitle} — ${rows.length} مشارك`, 11, false, "FF475467");
    sheet.getRow(1).height = 32;
    sheet.getRow(2).height = 20;
    sheet.getRow(3).height = 26;
    sheet.getRow(4).height = 22;
    sheet.getRow(5).height = 8;

    if (logoId !== null && logo) {
      const height = 92;
      const width = Math.round((logo.width / logo.height) * height);
      sheet.addImage(logoId, { tl: { col: 0.15, row: 0.15 }, ext: { width, height } });
    }

    const header = sheet.getRow(6);
    header.height = 26;
    COLUMNS.forEach((column, i) => {
      const cell = header.getCell(i + 1);
      cell.value = column.header;
      cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${primary}` } };
      cell.alignment = { horizontal: "center", vertical: "middle", readingOrder: "rtl" };
      cell.border = border;
    });

    rows.forEach(({ row: result, rank }, index) => {
      const row = sheet.addRow([
        rank,
        result.candidate.externalId != null ? Number(result.candidate.externalId) : "",
        result.candidate.fullName,
        result.candidate.category.labelAr,
        result.candidate.teacherName ?? "",
        result.judgeCount,
        result.averageScore,
        result.maxTotal,
        result.finalScoreOn20,
      ]);
      row.height = 21;
      const fill = rank <= 3 ? MEDAL_FILLS[rank - 1] : index % 2 === 1 ? "FFF5F6FA" : null;
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const isScore = col === SCORE_COLUMN;
        cell.font = {
          name: "Arial",
          size: 11,
          bold: isScore || col === 1,
          ...(isScore ? { color: { argb: `FF${primary}` } } : {}),
        };
        cell.alignment = {
          horizontal: COLUMNS[col - 1]?.center ? "center" : "right",
          vertical: "middle",
          readingOrder: "rtl",
          wrapText: true,
        };
        cell.border = border;
        if (col >= 7) cell.numFmt = "0.00";
        if (fill) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
        }
      });
    });

    sheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: last } };
    sheet.pageSetup.printTitlesRow = "6:6";
  }

  if (classes.length === 1) {
    addSheet(classes[0].label, `النتائج — الصنف: ${classes[0].label}`, classes[0].ranked);
  } else {
    addSheet(
      "كل النتائج",
      "النتائج — الترتيب داخل كل صنف",
      classes.flatMap((c) => c.ranked),
    );
    for (const c of classes) addSheet(c.label, `النتائج — الصنف: ${c.label}`, c.ranked);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  saveBlob(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `${fileSafe(`النتائج - ${competition.name}`)}.xlsx`,
  );
  return results.length;
}
