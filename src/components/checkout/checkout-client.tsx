"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Lock, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { moneyExact } from "@/lib/format";
import { cn } from "@/lib/cn";

type Method = "card" | "apple_pay" | "google_pay";
const METHODS: { id: Method; label: string; badge: React.ReactNode }[] = [
  { id: "card", label: "Card", badge: <span className="flex items-center gap-1.5"><span className="rounded-[4px] bg-white px-1.5 py-0.5 text-[10px] font-extrabold italic tracking-tight text-[#1a1f71]">VISA</span><span className="relative flex h-[18px] w-7 items-center rounded-[4px] bg-white px-1"><span className="size-3 rounded-full bg-[#eb001b]" /><span className="-ml-1.5 size-3 rounded-full bg-[#f79e1b] mix-blend-multiply" /></span></span> },
  { id: "apple_pay", label: "Apple Pay", badge: <span className="rounded-[4px] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-black"> Pay</span> },
  { id: "google_pay", label: "Google Pay", badge: <span className="rounded-[4px] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-black"><span className="text-[#4285f4]">G</span> Pay</span> },
];

/** Card, Apple Pay or Google Pay. Stripe takes the payment; wallets only show where the device supports them. */
function MethodPicker({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="sr-only">Payment method</legend>
      {METHODS.map((m) => (
        <label key={m.id} className={cn("flex h-[52px] cursor-pointer items-center gap-3 rounded-control border-2 bg-surface px-4 transition", value === m.id ? "border-accent" : "border-edge")}>
          <input type="radio" name="method" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} className="peer sr-only" />
          <span className={cn("flex size-5 items-center justify-center rounded-full border-2", value === m.id ? "border-accent" : "border-white/40")}>{value === m.id ? <span className="size-2.5 rounded-full bg-accent" /> : null}</span>
          <span className="flex-1 text-[15px] font-medium">{m.label}</span>
          {m.badge}
        </label>
      ))}
    </fieldset>
  );
}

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
  const [method, setMethod] = useState<Method>("card");
  const payLabel = `Pay ${moneyExact(p.totalCents, p.currency)}`;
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
        <MethodPicker value={method} onChange={setMethod} />
        <Elements stripe={stripePromise} options={{ clientSecret: payment.clientSecret, appearance: stripeAppearance, loader: "auto" }}>
          <PayForm reference={payment.reference} method={method} label={payLabel} />
        </Elements>
      </section>
    );
  }

  return (
    <form onSubmit={reserve} className="flex flex-col gap-5">
      {!isFree ? <><h2 className="sr-only">Payment method</h2><MethodPicker value={method} onChange={setMethod} /></> : null}
      <h2 className="mt-2 text-[17px] font-semibold">Your details</h2>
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
      <Button size="lg" loading={busy} disabled={!isFree && !p.stripeKey}>{isFree ? "Confirm registration" : <><Lock className="size-5" /> {payLabel}</>}</Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-faint"><Lock className="size-3.5" /> Payments are processed securely by Stripe. We never see your card number.</p>
    </form>
  );
}

function PayForm({ reference, method, label }: { reference: string; method: Method; label: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [walletMissing, setWalletMissing] = useState(false);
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
      {method === "card" ? (
        <>
          <PaymentElement options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never" } }} />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button size="lg" loading={busy} disabled={!stripe} onClick={confirm}><Lock className="size-5" /> {label}</Button>
        </>
      ) : (
        <>
          <ExpressCheckoutElement key={method} onConfirm={confirm}
            onReady={(e) => setWalletMissing(!(method === "apple_pay" ? e.availablePaymentMethods?.applePay : e.availablePaymentMethods?.googlePay))}
            options={{ buttonHeight: 52, buttonType: { applePay: "buy", googlePay: "buy" }, paymentMethods: { applePay: method === "apple_pay" ? "always" : "never", googlePay: method === "google_pay" ? "always" : "never", link: "never", amazonPay: "never", paypal: "never" } }} />
          {walletMissing ? <Notice tone="warning">{method === "apple_pay" ? "Apple Pay" : "Google Pay"} isn&apos;t set up on this device or browser. Choose Card instead.</Notice> : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </>
      )}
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
