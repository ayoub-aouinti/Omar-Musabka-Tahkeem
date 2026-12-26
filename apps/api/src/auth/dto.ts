import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail({}, { message: "البريد الإلكتروني غير صالح" })
  email!: string;

  @IsString()
  @MinLength(6, { message: "كلمة المرور قصيرة جدًا" })
  password!: string;
}

export class RegisterDto {
  @IsString()
  @MinLength(2, { message: "الاسم قصير جدًا" })
  @MaxLength(80)
  name!: string;

  @IsEmail({}, { message: "البريد الإلكتروني غير صالح" })
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8, { message: "كلمة المرور يجب ألّا تقلّ عن 8 أحرف" })
  @MaxLength(128)
  password!: string;
}

/** The plaintext token scanned out of a judge's QR card. */
export class QrLoginDto {
  @IsString()
  @IsNotEmpty({ message: "رمز الدخول مفقود" })
  token!: string;
}

/** The typed `رمز التحقّق`, in any casing, with or without the dash. */
export class CodeLoginDto {
  @IsString()
  @IsNotEmpty({ message: "أدخل رمز التحقّق" })
  code!: string;
}
