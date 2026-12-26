import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { formatAccessCode, normalizeAccessCode } from "@tahkeem/shared";
import { AuthShell } from "../components/AuthShell";
import { Banner, Button, Field, Icon, Input } from "../components/ui";
import { QrScanner } from "../judge/QrScanner";
import { homePathFor, useAuth } from "../lib/auth";

type Mode = "organiser" | "judge";

const MODES: Array<{ id: Mode; label: string; icon: string }> = [
  { id: "organiser", label: "منظّم", icon: "apartment" },
  { id: "judge", label: "محكّم", icon: "gavel" },
];

export function LoginPage() {
  const { user, isLoading, login, loginWithCode, loginWithQr } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get("as") === "judge" ? "judge" : "organiser";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to={homePathFor(user)} replace />;
  }

  function switchMode(next: Mode) {
    setError(null);
    setParams(next === "judge" ? { as: "judge" } : {}, { replace: true });
  }

  async function run(action: () => Promise<{ role: string }>) {
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await action();
      navigate(signedIn.role === "ADMIN" ? "/" : "/judge", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تسجيل الدخول");
    } finally {
      setSubmitting(false);
    }
  }

  function submitOrganiser(event: FormEvent) {
    event.preventDefault();
    void run(() => login(email.trim(), password));
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    void run(() => loginWithCode(code));
  }

  const codeComplete = normalizeAccessCode(code).length === 8;

  return (
    <AuthShell>
      <h1 className="font-headline-lg text-3xl text-on-surface">تسجيل الدخول</h1>

      <div
        role="tablist"
        aria-label="نوع الحساب"
        className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-surface-container p-1"
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            role="tab"
            type="button"
            aria-selected={mode === m.id}
            onClick={() => switchMode(m.id)}
            className={[
              "flex min-h-[44px] items-center justify-center gap-2 rounded-full font-label-md text-sm font-medium transition-colors",
              mode === m.id
                ? "bg-surface-container-lowest text-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface",
            ].join(" ")}
          >
            <Icon name={m.icon} className="text-[20px]" />
            {m.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {error ? (
          <div className="mb-4">
            <Banner tone="error">{error}</Banner>
          </div>
        ) : null}

        {mode === "organiser" ? (
          <form onSubmit={submitOrganiser} className="flex flex-col gap-4">
            <Field label="البريد الإلكتروني" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="username"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[44px] text-start"
              />
            </Field>
            <Field label="كلمة المرور" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] text-start"
              />
            </Field>
            <Button
              type="submit"
              loading={submitting}
              className="mt-2 min-h-[46px] w-full"
            >
              دخول إلى جمعياتي
            </Button>
            <p className="text-center font-body-md text-sm text-on-surface-variant">
              جمعيتكم ليست على تنافس بعد؟{" "}
              <Link
                to="/register"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                أنشئ حسابًا
              </Link>
            </p>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="font-body-md text-sm leading-7 text-on-surface-variant">
              استعمل بطاقة الدخول التي سلّمتها لك الجمعية: امسح رمز QR، أو اكتب
              رمز التحقّق المطبوع تحته.
            </p>

            <Button
              type="button"
              icon="qr_code_scanner"
              className="min-h-[52px] w-full text-base"
              onClick={() => {
                setError(null);
                setScanning(true);
              }}
            >
              مسح رمز QR
            </Button>

            <div className="flex items-center gap-3 font-body-md text-xs text-on-surface-variant">
              <span className="h-px flex-1 bg-outline-variant" />
              أو
              <span className="h-px flex-1 bg-outline-variant" />
            </div>

            <form onSubmit={submitCode} className="flex flex-col gap-4">
              <Field label="رمز التحقّق" htmlFor="code" hint="ثمانية أحرف وأرقام، مثل ABCD-EFGH">
                <Input
                  id="code"
                  dir="ltr"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  maxLength={9}
                  value={code}
                  onChange={(e) => setCode(formatAccessCode(e.target.value))}
                  placeholder="ABCD-EFGH"
                  className="tabular min-h-[56px] text-center text-2xl font-semibold tracking-[0.18em] placeholder:font-normal placeholder:text-outline-variant"
                />
              </Field>
              <Button
                type="submit"
                variant="outline"
                loading={submitting}
                disabled={!codeComplete}
                className="min-h-[46px] w-full"
              >
                دخول بالرمز
              </Button>
            </form>
          </div>
        )}
      </div>

      {scanning ? (
        <QrScanner
          onClose={() => setScanning(false)}
          onResult={(text) => {
            setScanning(false);
            void run(() => loginWithQr(text));
          }}
        />
      ) : null}
    </AuthShell>
  );
}
