import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CreditCard, ExternalLink, Smartphone } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import type { StringKey } from "../i18n/strings";
import { type Payment, type PaymentChannel, usePayment } from "../lib/billing";
import { formatRwf } from "../lib/jobs";
import { formatPhone, isValidPhone, normalizePhone } from "../lib/phone";
import { ErrorBanner, PhoneField } from "./Form";
import { Dual, Stacked } from "./Text";

export const CHANNEL_ICONS: Record<PaymentChannel, typeof Smartphone> = { MOBILE_MONEY: Smartphone, CARD: CreditCard };
const CHANNEL_LABELS: Record<PaymentChannel, StringKey> = { MOBILE_MONEY: "payMobileMoney", CARD: "payCard" };
const CHANNEL_TEXT: Record<PaymentChannel, StringKey> = { MOBILE_MONEY: "payMobileMoneyText", CARD: "payCardText" };

/** A large radio choice with an icon, a label and a line of explanation. */
export function ChoiceCard({
  name,
  checked,
  onChange,
  icon: Icon,
  label,
  text,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  icon: typeof Smartphone;
  label: StringKey;
  text?: StringKey;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm ring-1 ring-line has-checked:bg-primary-soft has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-primary">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block font-semibold">
          <Dual k={label} />
        </span>
        {text && <Stacked k={text} className="mt-0.5 block text-xs text-muted" />}
      </span>
    </label>
  );
}

function PayButton({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-extrabold text-on-fill shadow-sm transition hover:bg-primary-dark disabled:opacity-60"
    >
      {busy ? (
        <span className="size-5 animate-spin rounded-full border-[3px] border-on-fill/30 border-t-on-fill" role="status" aria-label="Loading" />
      ) : (
        children
      )}
    </button>
  );
}

/**
 * Choosing mobile money or card and starting the payment. Card payers go to the provider's page and
 * come back to /pay/:id. Mobile money payers stay, and `onStarted` gets the waiting payment.
 */
export function PayForm({
  amountRwf,
  start,
  onStarted,
  extraChoices,
}: {
  amountRwf: number;
  start: (body: { channel: PaymentChannel; phone?: string }) => Promise<Payment>;
  onStarted: (payment: Payment) => void;
  /** More choices after mobile money and card, such as cash. Chosen, they replace this form's button. */
  extraChoices?: { key: string; render: (name: string, checked: boolean, choose: () => void) => ReactNode; action: ReactNode }[];
}) {
  const { state } = useAuth();
  const name = useId();
  const [choice, setChoice] = useState<string>("MOBILE_MONEY");
  const [phone, setPhone] = useState(() => (state.user ? formatPhone(state.user.phone).replace(/^\+250 /, "") : ""));
  const [phoneTouched, setPhoneTouched] = useState(false);

  const pay = useMutation({
    mutationFn: start,
    onSuccess: (payment) => {
      if (payment.status === "PENDING" && payment.checkoutUrl) {
        window.location.assign(payment.checkoutUrl);
        return;
      }
      onStarted(payment);
    },
  });

  const channel = choice === "MOBILE_MONEY" || choice === "CARD" ? choice : null;
  const phoneError = phoneTouched && !isValidPhone(phone) ? { type: "validate", message: "errPhone" } : undefined;
  const extra = extraChoices?.find((c) => c.key === choice);

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!channel) return;
        if (channel === "MOBILE_MONEY" && !isValidPhone(phone)) {
          setPhoneTouched(true);
          return;
        }
        pay.mutate({ channel, phone: channel === "MOBILE_MONEY" ? normalizePhone(phone) : undefined });
      }}
    >
      <ErrorBanner error={pay.error} />
      <fieldset>
        <legend className="mb-2 text-sm font-bold">
          <Dual k="payHowToPay" />
        </legend>
        <div className="grid gap-2">
          {(["MOBILE_MONEY", "CARD"] as const).map((c) => (
            <ChoiceCard
              key={c}
              name={name}
              checked={choice === c}
              onChange={() => setChoice(c)}
              icon={CHANNEL_ICONS[c]}
              label={CHANNEL_LABELS[c]}
              text={CHANNEL_TEXT[c]}
            />
          ))}
          {extraChoices?.map((c) => (
            <div key={c.key}>{c.render(name, choice === c.key, () => setChoice(c.key))}</div>
          ))}
        </div>
      </fieldset>

      {channel === "MOBILE_MONEY" && (
        <PhoneField
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          onBlur={() => setPhoneTouched(true)}
          error={phoneError as never}
          hint={<Dual k="payFromNumber" />}
        />
      )}

      {extra ? (
        extra.action
      ) : (
        <PayButton busy={pay.isPending}>
          <span>
            <Dual k="payNow" rwClassName="font-medium text-on-fill/75" /> {formatRwf(amountRwf)}
          </span>
        </PayButton>
      )}
    </form>
  );
}

/**
 * A payment that has started: waiting for approval on the phone or the card page, then done or
 * failed. Checks again every few seconds while it waits.
 */
export function PaymentProgress({
  paymentId,
  onSucceeded,
  onRetry,
  successAction,
}: {
  paymentId: string;
  onSucceeded?: (payment: Payment) => void;
  onRetry?: () => void;
  successAction?: ReactNode;
}) {
  const payment = usePayment(paymentId);
  const data = payment.data;

  useEffect(() => {
    if (data?.status === "SUCCEEDED") onSucceeded?.(data);
    // Only when it changes to succeeded, not when the callback changes.
  }, [data?.status]);

  if (payment.isError) return <ErrorBanner error={payment.error} />;
  if (!data) {
    return (
      <p role="status" className="flex items-center gap-3 text-sm text-muted">
        <span className="size-5 animate-spin rounded-full border-[3px] border-primary-soft border-t-primary" aria-hidden="true" />
        <Stacked k="payChecking" />
      </p>
    );
  }

  if (data.status === "SUCCEEDED") {
    return (
      <div className="space-y-4">
        <div role="status" className="flex items-start gap-3 rounded-xl bg-primary-soft p-4 text-primary">
          <CircleCheck className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-extrabold">
              <Dual k="paySucceededTitle" rwClassName="font-medium" />
            </p>
            <p className="mt-1 font-display text-lg font-extrabold">{formatRwf(data.amountRwf)}</p>
          </div>
        </div>
        {successAction}
      </div>
    );
  }

  if (data.status === "FAILED") {
    return (
      <div className="space-y-4">
        <div role="alert" className="flex items-start gap-3 rounded-xl bg-danger-soft p-4 text-danger">
          <CircleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-extrabold">
              <Dual k="payFailedTitle" rwClassName="font-medium" />
            </p>
            {data.failureReason && (
              <p lang="en" className="mt-1 text-sm">
                {data.failureReason}
              </p>
            )}
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-on-fill shadow-sm hover:bg-primary-dark"
          >
            <Dual k="payTryAgain" rwClassName="font-medium text-on-fill/75" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      {data.channel === "MOBILE_MONEY" ? (
        <div className="rounded-xl bg-tertiary-soft p-4 text-tertiary">
          <p className="flex items-center gap-2 font-extrabold">
            <Smartphone className="size-5 shrink-0" aria-hidden="true" />
            <Dual k="payPromptSent" rwClassName="font-medium" />
          </p>
          {data.payerPhone && <p className="mt-1 font-display text-lg font-extrabold">{formatPhone(data.payerPhone)}</p>}
          <Stacked k="payPromptText" className="mt-2 block text-sm" />
        </div>
      ) : (
        <div className="space-y-3 rounded-xl bg-tertiary-soft p-4 text-tertiary">
          <Stacked k="payCardWaiting" className="block text-sm font-semibold" />
          {data.checkoutUrl && (
            <a
              href={data.checkoutUrl}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-tertiary px-4 text-sm font-extrabold text-on-fill"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              <Dual k="payOpenCardPage" rwClassName="font-medium text-on-fill/75" />
            </a>
          )}
        </div>
      )}
      <p role="status" className="flex items-center gap-3 text-sm font-semibold text-muted">
        <span className="size-5 animate-spin rounded-full border-[3px] border-primary-soft border-t-primary" aria-hidden="true" />
        <span>
          <Dual k="payWaiting" /> · {formatRwf(data.amountRwf)}
        </span>
      </p>
    </div>
  );
}

/** Puts a payment the server just returned into the cache, so the progress view starts from it. */
export function useSeedPayment() {
  const queryClient = useQueryClient();
  const { state } = useAuth();
  return (payment: Payment) => queryClient.setQueryData(["billing", state.user?.id, "payment", payment.id], payment);
}
