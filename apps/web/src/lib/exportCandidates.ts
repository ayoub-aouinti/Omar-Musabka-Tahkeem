import { api } from "./api";
import { fileSafe, saveBlob } from "./judgeCard";
import { resolveTheme } from "./theme";
import { GENDER_LABELS } from "./labels";
import type { CandidateList, CandidateListItem, Organization } from "../types";

const PAGE = 200;

async function fetchAll(competitionId: string): Promise<CandidateListItem[]> {
  const all: CandidateListItem[] = [];
  for (;;) {
    const { data } = await api.get<CandidateList>("/candidates", {
      params: { competitionId, take: PAGE, skip: all.length },
    });
    all.push(...data.items);
    if (data.items.length === 0 || all.length >= data.total) return all;
  }
}

/** Excel embeds PNG/JPEG only; logos are stored as WebP, so re-encode. */
export async function logoAsPng(
  dataUrl: string,
): Promise<{ base64: string; width: number; height: number } | null> {
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    return {
      base64: canvas.toDataURL("image/png"),
      width: image.width,
      height: image.height,
    };
  } catch {
    return null;
  }
}

function birthDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

const COLUMNS: Array<{ header: string; width: number; center?: boolean }> = [
  { header: "العدد", width: 8, center: true },
  { header: "المعرّف", width: 11, center: true },
  { header: "الاسم واللقب", width: 34 },
  { header: "الصنف", width: 22, center: true },
  { header: "الجنس", width: 10, center: true },
  { header: "تاريخ الولادة", width: 15, center: true },
  { header: "المحفّظ(ة)", width: 30 },
  { header: "نطاق الحفظ", width: 36 },
];

/**
 * Export a competition's participants as a formatted workbook: one sheet with
 * everyone, then one per class — each headed by the association's logo and
 * name and the competition's name, in the association's colour.
 */
export async function exportCandidatesXlsx(
  competition: { id: string; name: string },
  organization: Pick<Organization, "name" | "logo" | "theme" | "location"> | null,
): Promise<number> {
  const [{ default: ExcelJS }, candidates] = await Promise.all([
    import("exceljs"),
    fetchAll(competition.id),
  ]);
  candidates.sort(
    (a, b) =>
      a.category.hizbCount - b.category.hizbCount ||
      Number(a.externalId ?? 0) - Number(b.externalId ?? 0),
  );

  const primary = resolveTheme(organization?.theme).primary.slice(1).toUpperCase();
  const logo = organization?.logo ? await logoAsPng(organization.logo) : null;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Tanafos";
  workbook.created = new Date();
  const logoId = logo
    ? workbook.addImage({ base64: logo.base64, extension: "png" })
    : null;

  const border = {
    top: { style: "thin" as const, color: { argb: "FFD0D5DD" } },
    bottom: { style: "thin" as const, color: { argb: "FFD0D5DD" } },
    left: { style: "thin" as const, color: { argb: "FFD0D5DD" } },
    right: { style: "thin" as const, color: { argb: "FFD0D5DD" } },
  };
  const last = COLUMNS.length;
  const used = new Set<string>();

  function addSheet(title: string, subtitle: string, rows: CandidateListItem[]) {
    // Sheet names: max 31 chars, none of \ / ? * [ ] :, and unique.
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

    // Rows 1–4: the letterhead. The logo sits at the leading (right) edge.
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

    rows.forEach((candidate, index) => {
      const row = sheet.addRow([
        index + 1,
        candidate.externalId != null ? Number(candidate.externalId) : "",
        candidate.fullName,
        candidate.category.labelAr,
        GENDER_LABELS[candidate.gender],
        birthDate(candidate.birthDate),
        candidate.teacherName ?? "",
        candidate.scopeRaw,
      ]);
      row.height = 21;
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.font = { name: "Arial", size: 11 };
        cell.alignment = {
          horizontal: COLUMNS[col - 1]?.center ? "center" : "right",
          vertical: "middle",
          readingOrder: "rtl",
          wrapText: true,
        };
        cell.border = border;
        if (index % 2 === 1) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F6FA" } };
        }
      });
    });

    sheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: last } };
    sheet.pageSetup.printTitlesRow = "6:6";
  }

  addSheet("كل المشاركين", "قائمة المشاركين", candidates);
  const classes = new Map<string, CandidateListItem[]>();
  for (const candidate of candidates) {
    const list = classes.get(candidate.category.labelAr) ?? [];
    list.push(candidate);
    classes.set(candidate.category.labelAr, list);
  }
  if (classes.size > 1) {
    for (const [label, rows] of classes) addSheet(label, `الصنف: ${label}`, rows);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  saveBlob(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `${fileSafe(`المشاركون - ${competition.name}`)}.xlsx`,
  );
  return candidates.length;
}
