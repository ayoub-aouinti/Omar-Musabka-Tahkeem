import { toDisplayDigits } from "@tahkeem/shared";
import { resolveTheme, FONTS } from "./theme";
import type { AccessGrant, Organization } from "../types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("تعذّر تحميل الصورة"));
    image.src = src;
  });
}

export function formatCardExpiry(iso: string): string {
  return toDisplayDigits(
    new Intl.DateTimeFormat("ar-TN-u-ca-gregory", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso)),
  );
}

/** Shrink the font until the text fits the card's width. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  family: string,
  maxWidth: number,
): void {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${family}`;
    px -= 2;
  } while (ctx.measureText(text).width > maxWidth && px > 18);
}

/**
 * Draw a judge's card — the association's logo and name, the competition, the
 * judge, the QR, the typed code and the expiry — and return it as a PNG blob.
 * Same content as the printed sheet, as an image that can be sent by message.
 */
export async function renderCardPng(
  card: AccessGrant,
  organization: Pick<Organization, "name" | "logo" | "theme"> | null,
): Promise<Blob> {
  const theme = resolveTheme(organization?.theme);
  const body = `"${FONTS[theme.bodyFont].family}", "IBM Plex Sans Arabic", sans-serif`;
  const heading = `"${FONTS[theme.headingFont].family}", ${body}`;
  await document.fonts.ready;

  const W = 900;
  const H = 1290;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّر إنشاء الصورة");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  // The association's colours as a band across the top.
  ctx.fillStyle = theme.primary;
  ctx.fillRect(0, 0, W, 18);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, 18, W, 6);

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const cx = W / 2;
  let y = 70;

  if (organization?.logo) {
    try {
      const logo = await loadImage(organization.logo);
      const box = 150;
      const scale = Math.min(box / logo.width, box / logo.height);
      const w = logo.width * scale;
      const h = logo.height * scale;
      ctx.drawImage(logo, cx - w / 2, y + (box - h) / 2, w, h);
      y += box + 44;
    } catch {
      y += 30;
    }
  } else {
    y += 30;
  }

  ctx.fillStyle = "#101828";
  if (organization?.name) {
    fitText(ctx, organization.name, 700, 40, heading, W - 120);
    ctx.fillText(organization.name, cx, y);
    y += 50;
  }
  ctx.fillStyle = "#475467";
  fitText(ctx, card.competitionName, 500, 30, body, W - 120);
  ctx.fillText(card.competitionName, cx, y);
  y += 40;
  ctx.font = `400 24px ${body}`;
  ctx.fillText("بطاقة دخول المحكّم", cx, y);
  y += 70;

  ctx.fillStyle = "#101828";
  fitText(ctx, card.judgeName, 700, 52, heading, W - 120);
  ctx.fillText(card.judgeName, cx, y);
  y += 40;

  const qr = await loadImage(card.qrDataUrl);
  const size = 480;
  ctx.drawImage(qr, cx - size / 2, y, size, size);
  y += size + 56;

  ctx.fillStyle = "#475467";
  ctx.font = `400 26px ${body}`;
  ctx.fillText("أو أدخل رمز التحقّق يدويًا", cx, y);
  y += 78;

  // The code is Latin: draw it left-to-right with wide tracking.
  ctx.direction = "ltr";
  ctx.fillStyle = theme.primary;
  ctx.font = `700 76px "IBM Plex Sans Arabic", system-ui, sans-serif`;
  const spaced = card.accessCode.split("").join("\u200a\u200a");
  ctx.fillText(spaced, cx, y);
  y += 70;

  ctx.direction = "rtl";
  ctx.fillStyle = "#101828";
  ctx.font = `500 28px ${body}`;
  ctx.fillText(`صالح حتى ${formatCardExpiry(card.expiresAt)}`, cx, y);
  y += 44;
  ctx.fillStyle = "#667085";
  ctx.font = `400 22px ${body}`;
  ctx.fillText(`مرجع البطاقة: ${card.displayCode}`, cx, y);
  y += 38;
  ctx.fillText("صالحة لعدّة عمليات دخول حتى تاريخ الانتهاء. لا تشاركها مع أحد.", cx, y);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("تعذّر إنشاء الصورة"))),
      "image/png",
    ),
  );
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A name that is safe as a file name on any system. */
export function fileSafe(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}
