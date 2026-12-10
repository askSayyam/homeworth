"use client";

/** Register — CSR. Client-side validation mirrors the API's rules (the API
 * re-checks everything); the password rules tick off live as you type. */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/Button";
import { FormField } from "@/components/FormField";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RULES = [
  { label: "8 or more characters", ok: (p: string) => p.length >= 8 },
  { label: "An uppercase and a lowercase letter", ok: (p: string) => /[a-z]/.test(p) && /[A-Z]/.test(p) },
  { label: "A number", ok: (p: string) => /\d/.test(p) },
  { label: "A symbol", ok: (p: string) => /[^A-Za-z0-9]/.test(p) },
];

function RegisterForm() {
  const { register } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next") || "/app";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  const errs = {
    name: name.trim().length < 2 ? "Enter your name (2 characters or more)." : null,
    email: !EMAIL.test(email.trim()) ? "Enter an email like name@example.com." : null,
    password: RULES.every((r) => r.ok(password)) ? null : "The password does not meet every rule yet.",
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (errs.name || errs.email || errs.password) return;
    setBusy(true);
    setError(null);
    setFieldErr({});
    try {
      await register(name.trim(), email.trim(), password);
      router.replace(next.startsWith("/") ? next : "/app");
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setFieldErr(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormField label="Name" autoComplete="name" value={name} onChange={setName} error={touched ? errs.name || fieldErr.name : null} />
      <FormField label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={touched ? errs.email || fieldErr.email : null} />
      <FormField
        label="Password"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
        error={touched ? errs.password || fieldErr.password : null}
        hint={
          <ul className="mt-1 grid gap-1" aria-label="Password rules">
            {RULES.map((r) => {
              const ok = r.ok(password);
              return (
                <li key={r.label} className={`flex items-center gap-2 ${ok ? "text-[#1f7a37]" : "text-muted"}`}>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                    {ok ? (
                      <path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    ) : (
                      <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="1.2" />
                    )}
                  </svg>
                  {r.label}
                  <span className="sr-only">{ok ? "(met)" : "(not met)"}</span>
                </li>
              );
            })}
          </ul>
        }
      />
      {error && (
        <p role="alert" className="border border-apwa-red bg-[#fdecea] px-3 py-2.5 text-sm text-[#a3221e]">
          {error}
        </p>
      )}
      <Button type="submit" loading={busy} className="w-full">
        Create account
      </Button>
    </form>
  );
}

export default function RegisterPage() {
  return (
    <AuthShell
      title="Stake your claim."
      lede="An account keeps your estimates, saved homes and comparables in one place. It takes ten seconds."
      foot={
        <>
          Already have an account?{" "}
          <Link href="/login?next=/app" className="font-semibold text-vellum underline">
            Sign in
          </Link>
        </>
      }
    >
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
