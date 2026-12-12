"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { signIn, signInWithGoogle } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";

export function LoginForm({ next, defaultEmail, mode, supabase, devAuth, initialError, google = false }: { next: string; defaultEmail: string; mode: "signin" | "signup"; supabase: boolean; devAuth: boolean; initialError: string | null; google?: boolean }) {
  const [state, action, pending] = useActionState(signIn, initialError ? { error: initialError } : null);
  const [usePassword, setUsePassword] = useState(false);
  const [m, setM] = useState(mode);
  if (state?.sent) return <Notice tone="success">{state.sent}</Notice>;
  return (
    <div className="flex flex-col gap-5">
      {devAuth ? <Notice tone="warning">Development sign-in: enter any email. Demo accounts: admin@tivio.test, alex@tivio.test, sam@tivio.test.</Notice> : null}
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="mode" value={m} />
        {m === "signup" ? (
          <Field label="Full name" htmlFor="fullName"><Input id="fullName" name="fullName" autoComplete="name" /></Field>
        ) : null}
        <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required defaultValue={defaultEmail} /></Field>
        {supabase && usePassword ? (
          <Field label="Password" htmlFor="password" hint={m === "signup" ? "At least 10 characters." : undefined}>
            <Input id="password" name="password" type="password" autoComplete={m === "signup" ? "new-password" : "current-password"} required minLength={m === "signup" ? 10 : 1} />
          </Field>
        ) : null}
        {state?.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <Button size="lg" loading={pending}>{supabase && !usePassword ? "Email me a sign-in link" : m === "signup" ? "Create account" : "Continue"}</Button>
      </form>
      {supabase ? (
        <div className="flex flex-col gap-3">
          <button type="button" className="text-sm text-muted hover:text-fg" onClick={() => setUsePassword((v) => !v)}>{usePassword ? "Use a sign-in link instead" : "Use a password instead"}</button>
          {google ? (
            <form action={signInWithGoogle}>
              <input type="hidden" name="next" value={next} />
              <Button variant="secondary" size="lg" className="w-full">Continue with Google</Button>
            </form>
          ) : null}
          <button type="button" className="text-sm text-muted hover:text-fg" onClick={() => setM(m === "signup" ? "signin" : "signup")}>{m === "signup" ? "Already have an account? Log in" : "New here? Create an account"}</button>
        </div>
      ) : null}
      <p className="text-center text-xs text-faint">By continuing you agree to our <Link href="/legal/terms" className="underline">terms</Link> and <Link href="/legal/privacy" className="underline">privacy policy</Link>.</p>
    </div>
  );
}
