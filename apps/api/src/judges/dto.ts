import { Gender } from "@prisma/client";
import { Type } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
} from "class-validator";

export class CreateJudgeDto {
  /** The association whose panel the judge joins. */
  @IsString() organizationId!: string;
  @IsString() @MinLength(2) fullName!: string;
  @IsEnum(Gender) gender!: Gender;
  @IsOptional() @IsString() residence?: string;
  @IsOptional() @Type(() => Number) @IsInt() externalNo?: number;
}

export class UpdateJudgeDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  @IsOptional() @IsString() residence?: string;
}

const WEB_ORIGIN = {
  require_tld: false,
  require_protocol: true,
  protocols: ["http", "https"],
};

/** Change a live card's validity: `hours` from now. */
export class UpdateAccessDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(72, { message: "أقصى مدة للجلسة المؤقتة 72 ساعة" })
  hours!: number;

  @IsOptional() @IsUrl(WEB_ORIGIN) webOrigin?: string;
}

export class IssueAccessDto {
  @IsString() competitionId!: string;

  /** The dashboard offers 4, 8 and 24 hours. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(72, { message: "أقصى مدة للجلسة المؤقتة 72 ساعة" })
  hours!: number;

  /**
   * Where the web app is served from (the dashboard sends its own origin). The
   * QR then encodes a link that opens the judge's web interface directly;
   * without it the QR carries the bare token for the mobile app's scanner.
   */
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true, protocols: ["http", "https"] })
  webOrigin?: string;
}
