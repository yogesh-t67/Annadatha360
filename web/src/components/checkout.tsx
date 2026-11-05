"use client";

import clsx from "clsx";
import { Building2, Check, CreditCard, Loader2, Lock, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Logo } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtDateTime, inr, type Promotion } from "@/lib/promotions";

/**
 * The payment window for a promotion. Demo gateway: whatever details are entered, the payment goes through
 * (POST /promotions/{id}/pay). It walks through the same steps a real payment does (UPI approval, card OTP,
 * bank redirect) so Razorpay Checkout can replace it later without changing the flow around it.
 */

type Method = "upi" | "card" | "netbanking";
type Stage = "form" | "upi_wait" | "redirect" | "otp" | "processing" | "success" | "failed";

const BANKS = ["State Bank of India", "HDFC Bank", "ICICI Bank", "Axis Bank", "Kotak Mahindra Bank", "Union Bank of India"];
const MORE_BANKS = ["Bank of Baroda", "Canara Bank", "Indian Bank", "Punjab National Bank", "Andhra Pradesh Grameena Vikas Bank", "Telangana Grameena Bank", "Karur Vysya Bank", "Federal Bank", "IDFC FIRST Bank", "Yes Bank"];
const UPI_HANDLES = ["@okhdfcbank", "@okicici", "@oksbi", "@ybl", "@paytm"];
const STEPS = ["Verifying payment details", "Confirming with your bank", "Activating your promotion"];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function cardBrand(digits: string): string | null {
  if (/^4/.test(digits)) return "VISA";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^(60|65|81|82|508)/.test(digits)) return "RuPay";
  if (/^3[47]/.test(digits)) return "AMEX";
  return null;
}

export function Checkout({
  promotion,
  open,
  onClose,
  onPaid,
}: {
  promotion: Promotion | null;
  open: boolean;
  onClose: () => void;
  onPaid: (paid: Promotion) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState<Method>("upi");
  const [stage, setStage] = useState<Stage>("form");
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [paid, setPaid] = useState<Promotion | null>(null);

  const [upi, setUpi] = useState("");
  const [card, setCard] = useState({ number: "", expiry: "", cvv: "", name: "" });
  const [bank, setBank] = useState("");
  const [otp, setOtp] = useState("");
  const [countdown, setCountdown] = useState(300);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setStage("form");
      setStep(0);
      setError("");
      setPaid(null);
      setOtp("");
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (stage !== "upi_wait") return;
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [stage]);

  if (!promotion) return <dialog ref={ref} />;
  const amount = inr(promotion.total_paise);
  const busy = stage !== "form" && stage !== "success" && stage !== "failed";
  const digits = card.number.replace(/\D/g, "");
  const brand = cardBrand(digits);

  const ready =
    method === "upi" ? upi.trim().length > 0 : method === "card" ? digits.length > 0 : bank.length > 0;

  function body() {
    if (method === "upi") return { method, upi_id: upi.trim() };
    if (method === "card")
      return { method, card_number: digits, card_name: card.name, card_expiry: card.expiry, card_cvv: card.cvv };
    return { method, bank };
  }

  async function start() {
    if (!ready) return;
    setError("");
    if (method === "upi") {
      setCountdown(300);
      setStage("upi_wait");
      await wait(3800);
      await process();
    } else if (method === "card") {
      setStage("redirect");
      await wait(1500);
      setStage("otp");
    } else {
      setStage("redirect");
      await wait(1800);
      await process();
    }
  }

  async function process() {
    setStage("processing");
    setStep(0);
    const call = api<Promotion>(`/promotions/${promotion!.id}/pay`, { body: body() });
    try {
      for (let i = 1; i < STEPS.length; i++) {
        await wait(950);
        setStep(i);
      }
      const result = await call;
      await wait(700);
      setStep(STEPS.length);
      await wait(350);
      setPaid(result);
      setStage("success");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "We couldn't reach the bank. No money was taken.");
      setStage("failed");
    }
  }

  const close = () => {
    if (busy) return;
    if (paid) onPaid(paid);
    else onClose();
  };

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault(); // Escape: only when nothing is in progress
        close();
      }}
      aria-label="Payment"
      className="m-auto w-[min(27rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border-0 bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <div className="flex min-h-[32rem] flex-col">
          {/* Header: who is being paid and how much */}
          <div className="relative bg-brand-800 px-5 pb-5 pt-4 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 [&_span]:!text-white">
                <Logo showName={false} />
                <div className="leading-tight">
                  <p className="text-sm font-semibold">Annadata 360</p>
                  <p className="text-micro text-white/70">Promotion · {promotion.product_name}</p>
                </div>
              </div>
              {!busy && (
                <button type="button" aria-label="Close" onClick={close} className="rounded-full p-1.5 text-white/80 hover:bg-white/10">
                  <X className="size-5" />
                </button>
              )}
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-micro uppercase tracking-wider text-white/60">Amount to pay</p>
                <p className="text-3xl font-bold tabular-nums">{amount}</p>
              </div>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-micro font-semibold uppercase tracking-wider text-white/80">
                Test mode
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col">
            {stage === "form" && (
              <MethodForm
                method={method}
                setMethod={setMethod}
                upi={upi}
                setUpi={setUpi}
                card={card}
                setCard={setCard}
                brand={brand}
                bank={bank}
                setBank={setBank}
              />
            )}

            {stage === "upi_wait" && (
              <Centered>
                <div className="relative mb-5 flex size-20 items-center justify-center">
                  <span className="pay-ping absolute inset-0 rounded-full bg-brand-100" />
                  <span className="relative flex size-20 items-center justify-center rounded-full bg-brand-50">
                    <Smartphone className="size-9 text-brand-700" />
                  </span>
                </div>
                <p className="font-semibold">Approve the payment in your UPI app</p>
                <p className="mt-1 text-sm text-muted">
                  A request for <span className="font-medium text-ink">{amount}</span> was sent to{" "}
                  <span className="font-medium text-ink">{upi}</span>
                </p>
                <p className="mt-4 text-micro text-muted tabular-nums">
                  Request expires in {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, "0")}
                </p>
                <Bar />
              </Centered>
            )}

            {stage === "redirect" && (
              <Centered>
                <Building2 className="mb-4 size-10 text-brand-700" />
                <p className="font-semibold">
                  {method === "card" ? "Connecting to your card's bank" : `Redirecting to ${bank}`}
                </p>
                <p className="mt-1 text-sm text-muted">Please don&apos;t close this window or press back</p>
                <Bar />
              </Centered>
            )}

            {stage === "otp" && (
              <form
                className="pay-rise flex flex-1 flex-col p-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (otp.length >= 4) process();
                }}
              >
                <p className="text-micro font-semibold uppercase tracking-wider text-muted">{brand ?? "Card"} SecureCode</p>
                <p className="mt-2 font-semibold">Enter the one-time password</p>
                <p className="mt-1 text-sm text-muted">
                  Sent to the mobile number registered with your card ending {digits.slice(-4) || "••••"}
                </p>
                <input
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label="One-time password"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  className="mt-5 h-14 w-full rounded-lg border border-line text-center font-mono text-2xl tracking-[0.6em] focus:border-brand-600"
                  placeholder="••••••"
                />
                <p className="mt-2 text-micro text-muted">Test mode: any 4–6 digits work.</p>
                <button
                  type="submit"
                  disabled={otp.length < 4}
                  className="mt-auto h-12 w-full rounded-lg bg-brand-600 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
                >
                  Submit OTP
                </button>
              </form>
            )}

            {stage === "processing" && (
              <Centered>
                <Loader2 className="mb-5 size-10 animate-spin text-brand-600" />
                <p className="font-semibold">Processing your payment</p>
                <p className="mt-1 text-sm text-muted">This takes a few seconds. Please don&apos;t refresh.</p>
                <ul className="mt-6 w-full max-w-xs space-y-3 text-left">
                  {STEPS.map((s, i) => (
                    <li key={s} className={clsx("flex items-center gap-3 text-sm transition-opacity", i > step && "opacity-40")}>
                      <span
                        className={clsx(
                          "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                          i < step ? "border-brand-600 bg-brand-600 text-white" : "border-line",
                        )}
                      >
                        {i < step ? (
                          <Check className="pay-pop size-3.5" strokeWidth={3} />
                        ) : i === step ? (
                          <Loader2 className="size-3.5 animate-spin text-brand-600" />
                        ) : null}
                      </span>
                      {s}
                    </li>
                  ))}
                </ul>
              </Centered>
            )}

            {stage === "success" && paid && <Success promotion={paid} onDone={close} />}

            {stage === "failed" && (
              <Centered>
                <div className="pay-pop mb-4 flex size-16 items-center justify-center rounded-full bg-danger-bg">
                  <X className="size-8 text-danger" strokeWidth={3} />
                </div>
                <p className="font-semibold">Payment didn&apos;t go through</p>
                <p className="mt-1 text-sm text-muted">{error}</p>
                <button
                  type="button"
                  onClick={() => setStage("form")}
                  className="mt-6 h-11 rounded-lg bg-brand-600 px-6 font-semibold text-white hover:bg-brand-700"
                >
                  Try again
                </button>
              </Centered>
            )}

            {stage === "form" && (
              <div className="border-t border-line p-4">
                <button
                  type="button"
                  disabled={!ready}
                  onClick={start}
                  className="group relative h-12 w-full overflow-hidden rounded-lg bg-brand-600 font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-50"
                >
                  Pay {amount}
                </button>
                <p className="mt-2.5 flex items-center justify-center gap-1.5 text-micro text-muted">
                  <Lock className="size-3" /> Secure checkout · GST invoice included
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="pay-rise flex flex-1 flex-col items-center justify-center p-6 text-center">{children}</div>;
}

/** Thin moving bar: something is happening. */
function Bar() {
  return (
    <div className="mt-6 h-1 w-40 overflow-hidden rounded-full bg-brand-50">
      <div className="pay-slide h-full w-2/5 rounded-full bg-brand-600" />
    </div>
  );
}

function MethodForm({
  method,
  setMethod,
  upi,
  setUpi,
  card,
  setCard,
  brand,
  bank,
  setBank,
}: {
  method: Method;
  setMethod: (m: Method) => void;
  upi: string;
  setUpi: (v: string) => void;
  card: { number: string; expiry: string; cvv: string; name: string };
  setCard: (c: { number: string; expiry: string; cvv: string; name: string }) => void;
  brand: string | null;
  bank: string;
  setBank: (b: string) => void;
}) {
  const tabs: { code: Method; label: string; icon: typeof Smartphone; note: string }[] = [
    { code: "upi", label: "UPI", icon: Smartphone, note: "Google Pay, PhonePe, Paytm, BHIM" },
    { code: "card", label: "Card", icon: CreditCard, note: "Visa, Mastercard, RuPay" },
    { code: "netbanking", label: "Net banking", icon: Building2, note: "All major banks" },
  ];
  const input = "block h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm focus:border-brand-600";
  return (
    <div className="flex-1 p-4">
      <p className="mb-2 text-micro font-semibold uppercase tracking-wider text-muted">Pay with</p>
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {tabs.map(({ code, label, icon: Icon }) => (
          <button
            key={code}
            type="button"
            role="tab"
            aria-selected={method === code}
            onClick={() => setMethod(code)}
            className={clsx(
              "flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-micro font-medium transition",
              method === code ? "border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
            )}
          >
            <Icon className="size-5" />
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-micro text-muted">{tabs.find((t) => t.code === method)?.note}</p>

      <div key={method} className="pay-rise mt-4 space-y-3">
        {method === "upi" && (
          <>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">UPI ID</span>
              <input autoFocus className={input} placeholder="yourname@okhdfcbank" value={upi} onChange={(e) => setUpi(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {UPI_HANDLES.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setUpi((upi.split("@")[0] || "yourname") + h)}
                  className="rounded-full border border-line px-2.5 py-1 text-micro text-muted hover:border-brand-600 hover:text-brand-800"
                >
                  {h}
                </button>
              ))}
            </div>
          </>
        )}

        {method === "card" && (
          <>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Card number</span>
              <span className="relative block">
                <input
                  autoFocus
                  inputMode="numeric"
                  autoComplete="cc-number"
                  className={clsx(input, "pr-24 font-mono tracking-wider")}
                  placeholder="1234 5678 9012 3456"
                  value={card.number}
                  onChange={(e) =>
                    setCard({ ...card, number: e.target.value.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ") })
                  }
                />
                {brand && (
                  <span className="pay-pop absolute right-2 top-1/2 -translate-y-1/2 rounded bg-brand-800 px-1.5 py-0.5 text-micro font-bold italic tracking-wide text-white">
                    {brand}
                  </span>
                )}
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">Expiry</span>
                <input
                  inputMode="numeric"
                  autoComplete="cc-exp"
                  className={clsx(input, "font-mono")}
                  placeholder="MM / YY"
                  value={card.expiry}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setCard({ ...card, expiry: d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d });
                  }}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">CVV</span>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  className={clsx(input, "font-mono")}
                  placeholder="•••"
                  value={card.cvv}
                  onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                />
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Name on card</span>
              <input autoComplete="cc-name" className={input} value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
            </label>
          </>
        )}

        {method === "netbanking" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {BANKS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBank(b)}
                  className={clsx(
                    "flex h-12 items-center gap-2 rounded-lg border px-2.5 text-left text-micro font-medium transition",
                    bank === b ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:bg-canvas",
                  )}
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-canvas text-micro font-bold text-brand-800">
                    {b.split(" ").map((w) => w[0]).join("").slice(0, 3)}
                  </span>
                  <span className="line-clamp-2">{b}</span>
                </button>
              ))}
            </div>
            <select
              aria-label="Other banks"
              className={input}
              value={MORE_BANKS.includes(bank) ? bank : ""}
              onChange={(e) => setBank(e.target.value)}
            >
              <option value="">Other banks…</option>
              {MORE_BANKS.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </>
        )}
      </div>
    </div>
  );
}

const CONFETTI = ["bg-brand-600", "bg-accent", "bg-amber500", "bg-green400", "bg-blue500", "bg-danger"];

function Success({ promotion, onDone }: { promotion: Promotion; onDone: () => void }) {
  const pay = promotion.payment!;
  const live = promotion.status === "live";
  return (
    <div className="flex flex-1 flex-col items-center p-6 text-center">
      <div className="relative mt-2 flex size-24 items-center justify-center">
        <span className="pay-ripple absolute inset-0 rounded-full bg-green100" />
        {Array.from({ length: 18 }, (_, i) => {
          const angle = (i / 18) * Math.PI * 2;
          const dist = 70 + (i % 3) * 18;
          return (
            <span
              key={i}
              aria-hidden
              className={clsx("pay-burst absolute left-1/2 top-1/2 h-2.5 w-1.5 rounded-sm", CONFETTI[i % CONFETTI.length])}
              style={
                {
                  "--x": `${Math.cos(angle) * dist}px`,
                  "--y": `${Math.sin(angle) * dist}px`,
                  "--r": `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
                } as React.CSSProperties
              }
            />
          );
        })}
        <svg viewBox="0 0 56 56" className="pay-pop relative size-24" aria-hidden>
          <circle cx="28" cy="28" r="26" className="fill-green500" />
          <circle cx="28" cy="28" r="26" fill="none" strokeWidth="3" className="pay-circle stroke-green600" />
          <path d="M16 29 l8 8 l16 -17" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="pay-tick" />
        </svg>
      </div>

      <h2 className="pay-rise mt-5 text-xl font-bold" style={{ animationDelay: "0.8s" }}>
        Payment successful
      </h2>
      <p className="pay-rise mt-1 text-sm text-muted" style={{ animationDelay: "0.9s" }}>
        {live ? (
          <>
            Your ad is <span className="font-semibold text-success">now live</span> for farmers in{" "}
            {promotion.district_names.join(", ")}
          </>
        ) : (
          <>Your ad starts on {fmtDateTime(promotion.starts_at)}</>
        )}
      </p>

      <dl
        className="pay-rise mt-5 w-full space-y-2 rounded-xl border border-dashed border-line bg-canvas p-4 text-left text-sm"
        style={{ animationDelay: "1s" }}
      >
        <Row label="Amount paid" value={<span className="font-bold">{inr(pay.amount_paise)}</span>} />
        <Row label="Paid with" value={`${pay.method_name} · ${pay.method_detail}`} />
        <Row label="Payment ID" value={<span className="font-mono text-micro">{pay.gateway_payment_id}</span>} />
        <Row label="Receipt" value={<span className="font-mono text-micro">{pay.receipt_no}</span>} />
        <Row label="Date" value={fmtDateTime(pay.paid_at)} />
      </dl>

      <button
        type="button"
        onClick={onDone}
        className="pay-rise mt-auto h-12 w-full rounded-lg bg-brand-600 font-semibold text-white hover:bg-brand-700"
        style={{ animationDelay: "1.1s" }}
      >
        View my promotion
      </button>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
