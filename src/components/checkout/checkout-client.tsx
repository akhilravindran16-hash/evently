"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Lock, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";

interface Props {
  eventId: string;
  eventSlug: string;
  items: { ticketTypeId: string; quantity: number; seatIds?: string[]; tableId?: string }[];
  promoCode: string | null;
  accessCode: string | null;
  totalCents: number;
  currency: string;
  viewer: { email: string; fullName: string } | null;
  stripeKey: string | null;
}

let stripePromise: Promise<Stripe | null> | null = null;

function newKey() {
  return crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
}

export function CheckoutClient(p: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [email, setEmail] = useState(p.viewer?.email ?? "");
  const [fullName, setFullName] = useState(p.viewer?.fullName ?? "");
  const [phone, setPhone] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<{ clientSecret: string; reference: string; expiresAt: string } | null>(null);
  // One idempotency key per checkout attempt: double taps and retries can't create two bookings.
  const [key, setKey] = useState(newKey);
  const isFree = p.totalCents === 0;

  const reserve = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!terms) return setError("Please accept the terms to continue.");
    setBusy(true);
    try {
      const res = await fetch("/api/checkout/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: p.eventId, items: p.items, promoCode: p.promoCode, accessCode: p.accessCode, buyer: { email, fullName, phone: phone || null }, marketingConsent: p.viewer ? marketing : undefined, idempotencyKey: key }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Something went wrong.");
        setKey(newKey());
        return;
      }
      if (body.status === "confirmed") {
        router.push(`/booking/confirmation?ref=${body.reference}`);
        return;
      }
      setPayment({ clientSecret: body.clientSecret, reference: body.reference, expiresAt: body.expiresAt });
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (payment && p.stripeKey) {
    stripePromise ??= loadStripe(p.stripeKey);
    return (
      <section className="flex flex-col gap-5">
        <HoldTimer expiresAt={payment.expiresAt} onExpire={() => router.replace(`/event/${p.eventSlug}/tickets?expired=1`)} />
        <Elements stripe={stripePromise} options={{ clientSecret: payment.clientSecret, appearance: stripeAppearance, loader: "auto" }}>
          <PayForm reference={payment.reference} />
        </Elements>
      </section>
    );
  }

  return (
    <form onSubmit={reserve} className="flex flex-col gap-5">
      <h2 className="text-title font-semibold">Your details</h2>
      {!p.viewer ? <p className="-mt-2 text-sm text-muted">No account needed. <a className="text-accent" href={`/login?next=${encodeURIComponent(`${pathname}?${search}`)}`}>Log in</a> to keep tickets in one place.</p> : null}
      <Field label="Email" hint="Your tickets are sent here." htmlFor="email">
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Full name" htmlFor="name" hint="Shown on your tickets.">
        <Input id="name" autoComplete="name" required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label="Phone (optional)" htmlFor="phone" hint="Only used by the organiser if the event changes.">
        <Input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <div className="flex flex-col gap-3">
        <Checkbox checked={terms} onChange={(e) => setTerms(e.target.checked)} label={<>I agree to the <a href="/legal/terms" target="_blank" className="underline">terms</a> and the event&apos;s refund policy.</>} />
        {p.viewer ? <Checkbox checked={marketing} onChange={(e) => setMarketing(e.target.checked)} label="Send me occasional event recommendations" description="Optional. Unsubscribe any time." /> : null}
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {!isFree && !p.stripeKey ? <Notice tone="warning">Card payments aren&apos;t configured on this environment yet, so paid tickets can&apos;t be bought. Free events still work.</Notice> : null}
      <Button size="lg" loading={busy} disabled={!isFree && !p.stripeKey}>{isFree ? "Confirm registration" : "Continue to payment"}</Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-faint"><Lock className="size-3.5" /> Payments are processed securely by Stripe. We never see your card number.</p>
    </form>
  );
}

function PayForm({ reference }: { reference: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const returnUrl = useMemo(() => `${location.origin}/booking/confirmation?ref=${reference}`, [reference]);

  const confirm = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const { error } = await stripe.confirmPayment({ elements, confirmParams: { return_url: returnUrl } });
    // Only reached on immediate errors; success redirects to the confirmation page, which verifies server-side.
    if (error) setError(error.message ?? "Payment failed. Please try another method.");
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-title font-semibold">Payment</h2>
      <ExpressCheckoutElement onConfirm={confirm} options={{ buttonHeight: 52, buttonType: { applePay: "buy", googlePay: "buy" } }} />
      <PaymentElement options={{ layout: { type: "accordion", defaultCollapsed: false } }} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button size="lg" loading={busy} disabled={!stripe} onClick={confirm}>Pay now</Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-faint"><Lock className="size-3.5" /> Secured by Stripe</p>
    </div>
  );
}

function HoldTimer({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [left, setLeft] = useState(() => new Date(expiresAt).getTime() - Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const l = new Date(expiresAt).getTime() - Date.now();
      setLeft(l);
      if (l <= 0) {
        clearInterval(t);
        onExpire();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [expiresAt, onExpire]);
  const m = Math.max(0, Math.floor(left / 60000));
  const s = Math.max(0, Math.floor((left % 60000) / 1000));
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-accent">
      <Timer className="size-4" /> Tickets held for <span className="font-semibold tabular-nums">{m}:{String(s).padStart(2, "0")}</span>
    </div>
  );
}

const stripeAppearance = {
  theme: "night" as const,
  variables: {
    colorPrimary: "#d7ff3a",
    colorBackground: "#1c1c1f",
    colorText: "#f4f4f2",
    colorTextSecondary: "#9a9aa1",
    colorDanger: "#ff5a5f",
    borderRadius: "16px",
    fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
    spacingUnit: "4px",
  },
  rules: { ".Input": { border: "none", boxShadow: "none", padding: "14px" }, ".Tab": { border: "none" } },
};
