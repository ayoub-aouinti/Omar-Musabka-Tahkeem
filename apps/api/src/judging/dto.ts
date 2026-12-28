import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  MaxLength,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";

export const MARK_KINDS = ["talathum", "tanbih", "fath"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

/** One error pinned to a word of the passage. */
export class ErrorMarkDto {
  @Type(() => Number) @IsInt() @Min(1) verseId!: number;
  /** Position of the word inside its verse, counted from 0. */
  @Type(() => Number) @IsInt() @Min(0) wordIndex!: number;
  @IsString() @MaxLength(80) word!: string;
  @IsIn(MARK_KINDS) kind!: MarkKind;
}

export class QuestionTallyDto {
  @IsString() questionId!: string;
  @Type(() => Number) @IsInt() @Min(0) talathumCount!: number;
  @Type(() => Number) @IsInt() @Min(0) tanbihCount!: number;
  @Type(() => Number) @IsInt() @Min(0) fathCount!: number;
  @Type(() => Boolean) @IsBoolean() cancelled!: boolean;
  /** اعتماد تقييم السؤال (true) vs حفظ كمسودّة (false). */
  @IsOptional() @Type(() => Boolean) @IsBoolean() confirmed?: boolean;

  /**
   * Where the errors fell. Optional: a client that only counts (the mobile app)
   * omits it and the stored marks are kept.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => ErrorMarkDto)
  marks?: ErrorMarkDto[];
}

export class CriterionScoreDto {
  @IsString() criterionId!: string;
  @Type(() => Number) @IsNumber() @Min(0) value!: number;
}

export class SubmitScoresDto {
  @IsString() sessionId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionTallyDto)
  questions!: QuestionTallyDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CriterionScoreDto)
  criterionScores!: CriterionScoreDto[];

  @IsOptional() @IsString() notes?: string;

  /** `false` saves a draft; `true` submits and locks the result. */
  @Type(() => Boolean)
  @IsBoolean()
  finalize!: boolean;
}

/** The organiser corrects one general-criterion mark of a submitted result. */
export class CorrectCriterionDto {
  @Type(() => Number) @IsNumber() @Min(0) value!: number;
  /** Needed only when several judges submitted a result for the candidate. */
  @IsOptional() @IsString() judgeId?: string;
}

/** The organiser marks a candidate absent, or reopens them. */
export class SetAbsenceDto {
  @IsBoolean() absent!: boolean;
}
