import { Gender } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

/** One free field the association adds to a judge, e.g. الهاتف / 98 000 000. */
export class JudgeExtraFieldDto {
  @IsString()
  @MinLength(1, { message: "اسم الخانة مطلوب" })
  @MaxLength(60)
  label!: string;

  @IsString() @MaxLength(300) value!: string;
}

export class CreateJudgeDto {
  /** The association whose panel the judge joins. */
  @IsString() organizationId!: string;
  @IsString() @MinLength(2) fullName!: string;
  @IsEnum(Gender) gender!: Gender;
  @IsOptional() @IsString() residence?: string;
  @IsOptional() @Type(() => Number) @IsInt() externalNo?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20, { message: "أقصى عدد للخانات الإضافية 20" })
  @ValidateNested({ each: true })
  @Type(() => JudgeExtraFieldDto)
  extraFields?: JudgeExtraFieldDto[];
}

export class UpdateJudgeDto {
  @IsOptional() @IsString() @MinLength(2) fullName?: string;
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  /** `null` (or an empty string) clears it. */
  @ValidateIf((_, v) => v !== null) @IsOptional() @IsString() residence?: string | null;
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  externalNo?: number | null;

  /** Replaces the whole list: send what should remain. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20, { message: "أقصى عدد للخانات الإضافية 20" })
  @ValidateNested({ each: true })
  @Type(() => JudgeExtraFieldDto)
  extraFields?: JudgeExtraFieldDto[];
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
