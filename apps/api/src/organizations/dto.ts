import { Type } from "class-transformer";
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

/** Font keys the web app knows how to load; anything else is rejected. */
export const THEME_FONTS = [
  "reem-kufi",
  "el-messiri",
  "aref-ruqaa",
  "amiri",
  "noto-naskh",
  "plex-arabic",
  "tajawal",
  "cairo",
  "noto-kufi",
  "readex",
  "almarai",
] as const;

export const THEME_RADII = ["sharp", "soft", "round"] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
/** ~260 KB of image once decoded — the client downsizes logos well below it. */
const MAX_LOGO_CHARS = 350_000;
const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export class ThemeDto {
  @IsOptional()
  @Matches(HEX, { message: "اللون الأساسي غير صالح" })
  primary?: string;

  @IsOptional()
  @Matches(HEX, { message: "لون التمييز غير صالح" })
  accent?: string;

  @IsOptional() @IsIn(THEME_FONTS) headingFont?: (typeof THEME_FONTS)[number];
  @IsOptional() @IsIn(THEME_FONTS) bodyFont?: (typeof THEME_FONTS)[number];
  @IsOptional() @IsIn(THEME_RADII) radius?: (typeof THEME_RADII)[number];
}

class OrganizationFieldsDto {
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;

  /** `null` removes the logo. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(MAX_LOGO_CHARS, { message: "حجم الشعار كبير جدًا" })
  @Matches(LOGO, { message: "صيغة الشعار غير مدعومة (PNG أو JPEG أو WebP)" })
  logo?: string | null;

  /** `null` resets to the platform's default look. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => ThemeDto)
  theme?: ThemeDto | null;
}

export class CreateOrganizationDto extends OrganizationFieldsDto {
  @IsString()
  @MinLength(2, { message: "اسم الجمعية قصير جدًا" })
  @MaxLength(120)
  name!: string;
}

export class UpdateOrganizationDto extends OrganizationFieldsDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: "اسم الجمعية قصير جدًا" })
  @MaxLength(120)
  name?: string;
}
