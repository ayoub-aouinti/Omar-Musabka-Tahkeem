import { createHash } from "node:crypto";
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { UserRole } from "@prisma/client";
import { isAccessCodeShaped, normalizeAccessCode } from "@tahkeem/shared";
import * as bcrypt from "bcryptjs";
import type { JwtPayload } from "../common/auth.types";
import { PrismaService } from "../prisma/prisma.service";

/** A judge fat-fingering a code gets a handful of tries; a script does not. */
const MAX_CODE_ATTEMPTS = 6;
const CODE_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

/** Sign-up is open, so cap how many accounts one client can mint. */
const MAX_REGISTRATIONS = 5;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;

/**
 * A QR may carry the bare token (older cards) or a link to the web app with
 * the token as its last segment or fragment. The token is base64url, so it
 * contains neither `/` nor `#` and is always whatever follows the last one.
 */
export function extractQrToken(scanned: string): string {
  return scanned.trim().split(/[/#]/).pop() ?? "";
}

export interface AuthResult {
  accessToken: string;
  user: {
    id: string;
    name: string;
    role: UserRole;
    judgeId?: string;
    competitionId?: string;
    expiresAt?: Date;
  };
}

/** QR tokens are stored hashed, so the plaintext only ever lives in the QR. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async loginWithPassword(email: string, password: string): Promise<AuthResult> {
    // Emails are stored as typed by whoever created the account; match them
    // without regard to case so «Admin@…» and «admin@…» are the same login.
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      include: { judge: true },
    });

    // Compare against a dummy hash when the user is missing so that a wrong
    // email and a wrong password take the same time to reject.
    const hash = user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinva";
    const ok = await bcrypt.compare(password, hash);

    if (!user || !ok || !user.isActive) {
      throw new UnauthorizedException("بيانات الاعتماد غير صحيحة");
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const payload: JwtPayload = {
      sub: user.id,
      role: user.role,
      name: user.name,
      ...(user.judge ? { judgeId: user.judge.id } : {}),
    };

    return {
      accessToken: await this.sign(payload, "JWT_ADMIN_TTL"),
      user: { id: user.id, name: user.name, role: user.role, judgeId: user.judge?.id },
    };
  }

  /**
   * Open sign-up for organisers. The account starts with no organization; the
   * user creates (or is added to) one from the dashboard.
   */
  async register(
    input: { name: string; email: string; password: string },
    clientKey: string,
  ): Promise<AuthResult> {
    const now = Date.now();
    const entry = this.registrations.get(clientKey);
    const live = entry && now - entry.firstAt <= REGISTRATION_WINDOW_MS;
    if (live && entry.count >= MAX_REGISTRATIONS) {
      throw new HttpException(
        "محاولات كثيرة. أعد المحاولة لاحقًا",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.registrations.set(
      clientKey,
      live ? { ...entry, count: entry.count + 1 } : { count: 1, firstAt: now },
    );

    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (existing) {
      throw new ConflictException("يوجد حساب بهذا البريد الإلكتروني");
    }

    const user = await this.prisma.user.create({
      data: {
        email,
        name: input.name.trim(),
        role: UserRole.ADMIN,
        passwordHash: await bcrypt.hash(input.password, 10),
        lastLoginAt: new Date(),
      },
    });

    const payload: JwtPayload = { sub: user.id, role: user.role, name: user.name };
    return {
      accessToken: await this.sign(payload, "JWT_ADMIN_TTL"),
      user: { id: user.id, name: user.name, role: user.role },
    };
  }

  private readonly registrations = new Map<
    string,
    { count: number; firstAt: number }
  >();

  /**
   * Exchange a scanned QR token for a judge access token.
   *
   * The credential stays valid for repeated logins until it expires or is
   * revoked — a judge may lose their session (app closed, phone died) and
   * scan the same card again. Each successful scan stamps `consumedAt` with
   * the most recent use, for display only; it does not gate future logins.
   */
  loginWithQr(token: string): Promise<AuthResult> {
    return this.redeem({ tokenHash: hashToken(extractQrToken(token)) });
  }

  /**
   * Exchange a typed `رمز التحقّق` for a judge access token — the fallback when
   * the camera will not read the card.
   *
   * The code is only 8 characters, so unlike the QR token it is within reach of
   * a guessing attack. Two defences: it expires within hours, and
   * `assertNotThrottled` caps attempts per client.
   */
  async loginWithCode(rawCode: string, clientKey: string): Promise<AuthResult> {
    this.assertNotThrottled(clientKey);

    const code = normalizeAccessCode(rawCode);
    if (!isAccessCodeShaped(code)) {
      this.recordFailure(clientKey);
      throw new UnauthorizedException("رمز التحقّق غير صالح");
    }

    try {
      const result = await this.redeem({ codeHash: hashToken(code) });
      this.attempts.delete(clientKey);
      return result;
    } catch (error) {
      this.recordFailure(clientKey);
      throw error;
    }
  }

  /** The shared redemption path for both secrets on a JudgeAccess row. */
  private async redeem(
    where: { tokenHash: string } | { codeHash: string },
  ): Promise<AuthResult> {
    const access = await this.prisma.judgeAccess.findUnique({
      where: where as never,
      include: { judge: true, competition: true },
    });

    if (!access) throw new UnauthorizedException("رمز الدخول غير صالح");
    if (access.revokedAt) throw new UnauthorizedException("تم إلغاء هذا الرمز");
    if (access.expiresAt <= new Date()) {
      throw new UnauthorizedException("انتهت صلاحية الرمز");
    }

    // Informational only — the most recent use, not a single-use gate.
    await this.prisma.judgeAccess.update({
      where: { id: access.id },
      data: { consumedAt: new Date() },
    });

    const payload: JwtPayload = {
      sub: access.judgeId,
      role: UserRole.JUDGE,
      name: access.judge.fullName,
      judgeId: access.judgeId,
      competitionId: access.competitionId,
    };

    // The session must not outlive the card it came from.
    const remainingMs = access.expiresAt.getTime() - Date.now();
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: Math.floor(remainingMs / 1000),
    });

    return {
      accessToken,
      user: {
        id: access.judgeId,
        name: access.judge.fullName,
        role: UserRole.JUDGE,
        judgeId: access.judgeId,
        competitionId: access.competitionId,
        expiresAt: access.expiresAt,
      },
    };
  }

  // ── brute-force throttling for the short code ──

  private readonly attempts = new Map<
    string,
    { count: number; firstAt: number }
  >();

  private assertNotThrottled(clientKey: string): void {
    const entry = this.attempts.get(clientKey);
    if (!entry) return;

    if (Date.now() - entry.firstAt > CODE_ATTEMPT_WINDOW_MS) {
      this.attempts.delete(clientKey);
      return;
    }
    if (entry.count >= MAX_CODE_ATTEMPTS) {
      throw new HttpException(
        "محاولات كثيرة. أعد المحاولة بعد ١٥ دقيقة",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private recordFailure(clientKey: string): void {
    const entry = this.attempts.get(clientKey);
    if (!entry || Date.now() - entry.firstAt > CODE_ATTEMPT_WINDOW_MS) {
      this.attempts.set(clientKey, { count: 1, firstAt: Date.now() });
      return;
    }
    entry.count += 1;
  }

  private sign(payload: JwtPayload, ttlKey: string): Promise<string> {
    return this.jwt.signAsync(payload, {
      expiresIn: this.config.get<string>(ttlKey) ?? "12h",
    });
  }
}
