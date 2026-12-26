import { randomBytes, randomInt } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Gender } from "@prisma/client";
import {
  ACCESS_CODE_ALPHABET,
  ACCESS_CODE_LENGTH,
  formatAccessCode,
} from "@tahkeem/shared";
import * as QRCode from "qrcode";
import { hashToken } from "../auth/auth.service";
import { open, seal } from "../common/secret-box";
import { PrismaService } from "../prisma/prisma.service";

export interface IssuedAccess {
  id: string;
  displayCode: string;
  expiresAt: Date;
  judgeId: string;
  judgeName: string;
  competitionId: string;
  competitionName: string;
  /** Plaintext token inside the QR. */
  token: string;
  /** The typed `رمز التحقّق`, grouped as ABCD-EFGH. */
  accessCode: string;
  /** The link the QR encodes, when the web address is known. */
  joinUrl: string | null;
  /** PNG data URI of the QR the judge scans. */
  qrDataUrl: string;
}

/** Uniform over the alphabet: `randomInt` avoids the modulo bias of `% len`. */
function generateAccessCode(): string {
  let code = "";
  for (let i = 0; i < ACCESS_CODE_LENGTH; i++) {
    code += ACCESS_CODE_ALPHABET[randomInt(ACCESS_CODE_ALPHABET.length)];
  }
  return code;
}

type ExtraField = { label: string; value: string };

/** Trim, and drop fields left without a name. */
function cleanExtraFields(fields?: ExtraField[]): ExtraField[] {
  return (fields ?? [])
    .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
    .filter((f) => f.label.length > 0);
}

@Injectable()
export class JudgesService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string, search?: string) {
    return this.prisma.judge.findMany({
      where: {
        organizationId,
        ...(search
          ? { fullName: { contains: search, mode: "insensitive" as const } }
          : {}),
      },
      orderBy: { externalNo: "asc" },
      include: {
        accessSessions: {
          where: { revokedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            displayCode: true,
            expiresAt: true,
            consumedAt: true,
            competitionId: true,
          },
        },
        _count: { select: { judgingSessions: true } },
      },
    });
  }

  async get(id: string) {
    const judge = await this.prisma.judge.findUnique({
      where: { id },
      include: { user: { select: { email: true, isActive: true } } },
    });
    if (!judge) throw new NotFoundException("المحكّم غير موجود");
    return judge;
  }

  create(input: {
    organizationId: string;
    fullName: string;
    gender: Gender;
    residence?: string;
    externalNo?: number;
    extraFields?: ExtraField[];
  }) {
    return this.prisma.judge.create({
      data: {
        organizationId: input.organizationId,
        fullName: input.fullName,
        gender: input.gender,
        residence: input.residence?.trim() || null,
        externalNo: input.externalNo,
        extraFields: cleanExtraFields(input.extraFields),
      },
    });
  }

  async update(
    id: string,
    input: Partial<{
      fullName: string;
      gender: Gender;
      residence: string | null;
      externalNo: number | null;
      extraFields: ExtraField[];
    }>,
  ) {
    await this.get(id);
    return this.prisma.judge.update({
      where: { id },
      data: {
        fullName: input.fullName?.trim(),
        gender: input.gender,
        ...(input.residence !== undefined
          ? { residence: input.residence?.trim() || null }
          : {}),
        ...(input.externalNo !== undefined
          ? { externalNo: input.externalNo }
          : {}),
        ...(input.extraFields !== undefined
          ? { extraFields: cleanExtraFields(input.extraFields) }
          : {}),
      },
    });
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.judge.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Mint a temporary QR credential for a judge on a competition.
   *
   * Issuing a new card revokes the judge's other live cards for that
   * competition, so exactly one credential is valid at a time — a lost card
   * stops working the moment a replacement is printed.
   */
  async issueAccess(
    judgeId: string,
    competitionId: string,
    hours: number,
    webOrigin?: string,
  ): Promise<IssuedAccess> {
    const judge = await this.get(judgeId);

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
    });
    if (!competition) throw new NotFoundException("المسابقة غير موجودة");

    await this.prisma.judgeAccess.updateMany({
      where: { judgeId, competitionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // 256 bits of entropy: unguessable. Sign-in checks its hash; the sealed
    // copy only serves to show the card again.
    const token = randomBytes(32).toString("base64url");
    // Short enough to type off a printed card; safe only because the credential
    // is short-lived and guesses are throttled in AuthService.
    const accessCode = generateAccessCode();
    const displayCode = `QX-${randomInt(1000, 9999)}`;
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000);

    const access = await this.prisma.judgeAccess.create({
      data: {
        judgeId,
        competitionId,
        tokenHash: hashToken(token),
        codeHash: hashToken(accessCode),
        tokenEnc: seal(token),
        codeEnc: seal(accessCode),
        displayCode,
        expiresAt,
      },
    });

    return this.renderCard(
      {
        id: access.id,
        displayCode,
        expiresAt,
        judgeId,
        judgeName: judge.fullName,
        competitionId,
        competitionName: competition.name,
      },
      token,
      accessCode,
      webOrigin,
    );
  }

  /**
   * A card that is still live, as it was issued — to look at again, reprint or
   * download. Cards issued before cards were kept have nothing to show.
   */
  async getCard(accessId: string, webOrigin?: string): Promise<IssuedAccess> {
    const access = await this.prisma.judgeAccess.findUnique({
      where: { id: accessId },
      include: {
        judge: { select: { fullName: true } },
        competition: { select: { name: true } },
      },
    });
    if (!access) throw new NotFoundException("البطاقة غير موجودة");
    if (access.revokedAt) throw new BadRequestException("أُلغيت هذه البطاقة");
    if (access.expiresAt <= new Date()) {
      throw new BadRequestException("انتهت صلاحية هذه البطاقة. ولّد بطاقة جديدة");
    }

    const token = open(access.tokenEnc);
    const accessCode = open(access.codeEnc);
    if (!token || !accessCode) {
      throw new BadRequestException(
        "هذه البطاقة أُصدرت قبل تفعيل حفظ البطاقات ولا يمكن عرضها. ولّد بطاقة جديدة",
      );
    }

    return this.renderCard(
      {
        id: access.id,
        displayCode: access.displayCode,
        expiresAt: access.expiresAt,
        judgeId: access.judgeId,
        judgeName: access.judge.fullName,
        competitionId: access.competitionId,
        competitionName: access.competition.name,
      },
      token,
      accessCode,
      webOrigin,
    );
  }

  /**
   * Change how long a live card lasts: `hours` from now. The same QR and code
   * keep working. A judge already signed in holds a session cut to the old
   * expiry, so after an extension they sign in once more with the same card.
   */
  async updateAccess(accessId: string, hours: number, webOrigin?: string) {
    const access = await this.prisma.judgeAccess.findUnique({
      where: { id: accessId },
    });
    if (!access) throw new NotFoundException("البطاقة غير موجودة");
    if (access.revokedAt) throw new BadRequestException("أُلغيت هذه البطاقة");

    await this.prisma.judgeAccess.update({
      where: { id: accessId },
      data: { expiresAt: new Date(Date.now() + hours * 3600 * 1000) },
    });
    return this.getCard(accessId, webOrigin);
  }

  private async renderCard(
    card: Omit<IssuedAccess, "token" | "accessCode" | "joinUrl" | "qrDataUrl">,
    token: string,
    accessCode: string,
    webOrigin?: string,
  ): Promise<IssuedAccess> {
    // With a known web address the QR is a link: any phone camera opens the
    // judge's web interface straight from it. The token rides in the fragment,
    // which browsers never send to a server, so it stays out of access logs.
    // The mobile app's scanner posts whatever it reads; AuthService peels the
    // token back out of the link, so one card serves both.
    const origin = (process.env.PUBLIC_WEB_URL || webOrigin || "").replace(
      /\/+$/,
      "",
    );
    const joinUrl = origin ? `${origin}/j#${token}` : null;

    const qrDataUrl = await QRCode.toDataURL(joinUrl ?? token, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 512,
      color: { dark: "#101828", light: "#ffffff" },
    });

    return {
      ...card,
      token,
      accessCode: formatAccessCode(accessCode),
      joinUrl,
      qrDataUrl,
    };
  }

  async revokeAccess(accessId: string) {
    const access = await this.prisma.judgeAccess.findUnique({
      where: { id: accessId },
    });
    if (!access) throw new NotFoundException("الرمز غير موجود");

    await this.prisma.judgeAccess.update({
      where: { id: accessId },
      data: { revokedAt: new Date() },
    });
    return { revoked: true };
  }

  /** Live QR sessions, for the dashboard's session table. */
  listAccess(competitionId: string) {
    return this.prisma.judgeAccess.findMany({
      where: { competitionId },
      orderBy: { createdAt: "desc" },
      include: { judge: { select: { id: true, fullName: true, gender: true } } },
    });
  }

  async stats(competitionId: string, organizationId: string) {
    const now = new Date();
    const [total, active, expired] = await Promise.all([
      this.prisma.judge.count({ where: { organizationId } }),
      this.prisma.judgeAccess.count({
        where: { competitionId, revokedAt: null, expiresAt: { gt: now } },
      }),
      this.prisma.judgeAccess.count({
        where: { competitionId, expiresAt: { lte: now } },
      }),
    ]);
    return { totalJudges: total, activeSessions: active, expiredSessions: expired };
  }
}
