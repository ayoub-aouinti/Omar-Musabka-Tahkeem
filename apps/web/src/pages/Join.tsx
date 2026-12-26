import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AuthShell } from "../components/AuthShell";
import { Banner, Button, Spinner } from "../components/ui";
import { useAuth } from "../lib/auth";

/**
 * Where a judge lands after pointing a phone camera at their card: the QR is a
 * link to `/j#<token>`. The token sits in the fragment so it never reaches a
 * server log; it is exchanged here for a session and wiped from the address bar.
 */
export function JoinPage() {
  const { loginWithQr } = useAuth();
  const navigate = useNavigate();
  const params = useParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = window.location.hash.replace(/^#/, "") || params.token || "";
    window.history.replaceState(null, "", "/j");
    if (!token) {
      setError("هذا الرابط لا يحمل رمز دخول. امسح الرمز من بطاقتك من جديد.");
      return;
    }
    loginWithQr(token)
      .then(() => navigate("/judge", { replace: true }))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "رمز الدخول غير صالح"),
      );
  }, [loginWithQr, navigate, params.token]);

  return (
    <AuthShell>
      {error ? (
        <div className="flex flex-col gap-4">
          <h1 className="font-headline-lg text-2xl text-on-surface">
            تعذّر فتح البطاقة
          </h1>
          <Banner tone="error">{error}</Banner>
          <p className="font-body-md text-sm leading-7 text-on-surface-variant">
            إن انتهت صلاحية البطاقة أو أُلغيت، اطلب من منظّم المسابقة بطاقة
            جديدة.
          </p>
          <Link to="/login?as=judge">
            <Button variant="outline" className="min-h-[46px] w-full">
              إدخال رمز التحقّق يدويًا
            </Button>
          </Link>
        </div>
      ) : (
        <div
          className="flex flex-col items-center gap-4 py-10 text-center"
          role="status"
        >
          <Spinner className="h-8 w-8 text-primary" />
          <p className="font-body-md text-on-surface-variant">
            جارٍ فتح بطاقة المحكّم…
          </p>
        </div>
      )}
    </AuthShell>
  );
}
