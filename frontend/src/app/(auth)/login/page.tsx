"use client";

/** Login — CSR: a form-driven page with no SEO value. */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/Button";
import { FormField } from "@/components/FormField";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next") || "/app";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailErr = touched && !EMAIL.test(email.trim()) ? "Enter an email like name@example.com." : null;
  const pwErr = touched && !password ? "Enter your password." : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!EMAIL.test(email.trim()) || !password) return;
    setBusy(true);
    setError(null);
    try {
      const user = await login(email.trim(), password);
      router.replace(next.startsWith("/admin") && user.role !== "admin" ? "/app" : next.startsWith("/") ? next : "/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormField label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={emailErr} />
      <FormField label="Password" type="password" autoComplete="current-password" value={password} onChange={setPassword} error={pwErr} />
      {error && (
        <p role="alert" className="border border-apwa-red bg-[#fdecea] px-3 py-2.5 text-sm text-[#a3221e]">
          {error}
        </p>
      )}
      <Button type="submit" loading={busy} className="w-full">
        Sign in
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back."
      lede="Your saved homes and every estimate you have run are waiting in the workspace."
      foot={
        <>
          New here?{" "}
          <Link href="/register?next=/app" className="font-semibold text-vellum underline">
            Create an account
          </Link>
        </>
      }
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
