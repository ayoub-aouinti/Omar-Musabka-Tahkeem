import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AuthShell } from "../components/AuthShell";
import { Banner, Button, Field, Input } from "../components/ui";
import { homePathFor, useAuth } from "../lib/auth";

export function RegisterPage() {
  const { user, isLoading, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to={homePathFor(user)} replace />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({ name: name.trim(), email: email.trim(), password });
      // A new account has no association yet — start by creating one.
      navigate("/organizations", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر إنشاء الحساب");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="font-headline-lg text-3xl text-on-surface">حساب جديد</h1>
      <p className="mt-2 font-body-md text-sm leading-7 text-on-surface-variant">
        حساب واحد يدير جمعية أو أكثر. بعد إنشائه تضيف جمعيتك وشعارها وألوانها.
      </p>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        {error ? <Banner tone="error">{error}</Banner> : null}

        <Field label="الاسم الكامل" htmlFor="name">
          <Input
            id="name"
            autoComplete="name"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[44px]"
          />
        </Field>
        <Field label="البريد الإلكتروني" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-[44px] text-start"
          />
        </Field>
        <Field label="كلمة المرور" htmlFor="password" hint="8 أحرف على الأقل">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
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
          إنشاء الحساب
        </Button>
        <p className="text-center font-body-md text-sm text-on-surface-variant">
          لديك حساب؟{" "}
          <Link
            to="/login"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            سجّل الدخول
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
