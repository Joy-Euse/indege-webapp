import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Banknote, CircleCheck, CircleHelp, Clock, Send, TriangleAlert, Wallet } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { StringKey } from "../i18n/strings";
import { api } from "../lib/api";
import { type Payment, useJobPayment } from "../lib/billing";
import {
  canFinish,
  formatDate,
  formatDateTime,
  formatRwf,
  type Job,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type PaymentStatus,
  paymentStatus,
} from "../lib/jobs";
import { useJobsKey } from "../lib/useJobs";
import { useWorkKey, type WorkerJob } from "../lib/work";
import { ErrorBanner } from "./Form";
import { ChoiceCard, PayForm, PaymentProgress, useSeedPayment } from "./PayParts";
import { Dual, Stacked } from "./Text";

const STATUS_STYLES: Record<PaymentStatus, string> = {
  UNPAID: "bg-secondary-soft text-secondary-dark",
  TO_CONFIRM: "bg-tertiary-soft text-tertiary",
  DISPUTED: "bg-danger-soft text-danger",
  SENDING: "bg-tertiary-soft text-tertiary",
  RECEIVED: "bg-primary-soft text-primary",
};

const STATUS_ICONS = { UNPAID: Clock, TO_CONFIRM: CircleHelp, DISPUTED: TriangleAlert, SENDING: Send, RECEIVED: CircleCheck };

/** How the customer sees each state, where it differs from the worker's words. */
const CUSTOMER_LABELS: Partial<Record<PaymentStatus, StringKey>> = {
  TO_CONFIRM: "payStatusAwaitingWorker",
  RECEIVED: "payStatusConfirmed",
};

/** Always an icon and words with the color, so it never relies on color alone. */
export function PaymentBadge({ status, side = "worker" }: { status: PaymentStatus; side?: "worker" | "customer" }) {
  const Icon = STATUS_ICONS[status];
  const label = (side === "customer" && CUSTOMER_LABELS[status]) || PAYMENT_STATUS_LABELS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLES[status]}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <Stacked k={label} className="leading-tight" />
    </span>
  );
}

function ActionButton({
  k,
  busy,
  disabled,
  onClick,
  tone = "primary",
}: {
  k: StringKey;
  busy: boolean;
  disabled?: boolean;
  onClick?: () => void;
  tone?: "primary" | "plain";
}) {
  const colors =
    tone === "primary"
      ? "bg-primary text-on-fill shadow-sm hover:bg-primary-dark"
      : "bg-card text-ink ring-1 ring-line hover:ring-primary/40";
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      disabled={busy || disabled}
      aria-busy={busy}
      className={`flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-sm font-extrabold transition disabled:opacity-60 ${colors}`}
    >
      {busy ? (
        <span className="size-5 animate-spin rounded-full border-[3px] border-current/30 border-t-current" role="status" aria-label="Loading" />
      ) : (
        <Dual k={k} rwClassName={tone === "primary" ? "font-medium text-on-fill/75" : "font-medium text-muted"} />
      )}
    </button>
  );
}

/** The wage, how it was paid, and when, as far as anyone has recorded it. */
function PaymentRecord({ job }: { job: Pick<Job, "wageRwf" | "paymentMethod" | "paidAt" | "completedAt" | "payoutStatus"> }) {
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-surface p-3 text-sm">
      <div>
        <dt className="text-xs font-semibold text-muted">
          <Dual k="payAmount" rwClassName="font-normal" />
        </dt>
        <dd className="font-display font-extrabold text-primary">{formatRwf(job.wageRwf)}</dd>
      </div>
      {job.paymentMethod && job.paidAt ? (
        <div>
          <dt className="text-xs font-semibold text-muted">
            <Dual k="payPaidBy" rwClassName="font-normal" />
          </dt>
          <dd className="font-semibold">
            <Dual k={PAYMENT_METHOD_LABELS[job.paymentMethod]} rwClassName="font-normal text-muted" />
            <span className="block text-xs font-normal text-muted">{formatDate(job.paidAt)}</span>
          </dd>
        </div>
      ) : (
        job.completedAt && (
          <div>
            <dt className="text-xs font-semibold text-muted">
              <Dual k="payDoneOn" rwClassName="font-normal" />
            </dt>
            <dd className="font-semibold">{formatDate(job.completedAt)}</dd>
          </div>
        )
      )}
    </dl>
  );
}

function PanelHeading({ id, status, side }: { id: string; status: PaymentStatus | null; side: "worker" | "customer" }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 id={id} className="flex items-center gap-2 font-extrabold">
        <Wallet className="size-5 text-primary" aria-hidden="true" />
        <span>
          <Dual k="payTitle" />
        </span>
      </h2>
      {status && <PaymentBadge status={status} side={side} />}
    </div>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="payment" className="space-y-4 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-line/60 lg:p-6">
      {children}
    </section>
  );
}

/** Words for where a payment stands. Payments through INDEGE have their own, since nobody confirms them by hand. */
function statusText(job: Pick<Job, "payoutStatus">, status: PaymentStatus, side: "customer" | "worker"): StringKey {
  if (job.payoutStatus) {
    const inApp = {
      customer: { PENDING: "payCustomerSending", FAILED: "payCustomerSendFailed", SUCCEEDED: "payCustomerInAppReceived" },
      worker: { PENDING: "payWorkerSending", FAILED: "payWorkerSendFailed", SUCCEEDED: "payWorkerInAppReceived" },
    } as const;
    return inApp[side][job.payoutStatus];
  }
  const byHand = {
    customer: { UNPAID: "payCustomerUnpaid", TO_CONFIRM: "payCustomerToConfirm", DISPUTED: "payCustomerDisputed", RECEIVED: "payCustomerReceived" },
    worker: { UNPAID: "payWorkerUnpaid", TO_CONFIRM: "payWorkerToConfirm", DISPUTED: "payWorkerDisputed", RECEIVED: "payWorkerReceived" },
  } as const;
  return byHand[side][status === "SENDING" ? "TO_CONFIRM" : status];
}

/**
 * On the customer's job: paying the worker through INDEGE by mobile money or card, or saying it was
 * paid in cash, and marking the job done.
 */
export function CustomerPaymentPanel({ job }: { job: Job }) {
  const queryClient = useQueryClient();
  const jobsKey = useJobsKey();
  const seed = useSeedPayment();
  const [paymentId, setPaymentId] = useState<string | null>(null);

  const status = paymentStatus(job);
  const hired = job.status === "ASSIGNED" || job.status === "IN_PROGRESS";
  const canPay = (hired && canFinish(job)) || status === "UNPAID" || status === "DISPUTED";
  // A payment started earlier, for example before reloading the page, is picked up again.
  const latest = useJobPayment(job.id, canPay);
  const waiting = latest.data?.status === "PENDING" ? latest.data.id : null;
  const current = paymentId ?? waiting;

  const refreshJob = () => queryClient.invalidateQueries({ queryKey: jobsKey });
  const record = useMutation({
    mutationFn: (action: "cash" | "later") =>
      hired
        ? api<{ job: Job }>(`/jobs/${job.id}/complete`, "POST", action === "cash" ? { paymentMethod: "CASH" } : {})
        : api<{ job: Job }>(`/jobs/${job.id}/payment`, "POST", { paymentMethod: "CASH" }),
    onSuccess: ({ job: updated }) => queryClient.setQueryData([...jobsKey, "job", job.id], updated),
    // Also after a failure: the worker may have recorded the payment on their side.
    onSettled: refreshJob,
  });

  if (!hired && !status) return null;

  if (hired && !canFinish(job)) {
    return (
      <Panel>
        <PanelHeading id="payment" status={null} side="customer" />
        <p className="text-sm text-muted">
          <Stacked k="payNotStarted" /> <span className="font-semibold text-ink">{formatDateTime(job.startsAt)}</span>
        </p>
      </Panel>
    );
  }

  return (
    <Panel>
      <PanelHeading id="payment" status={status} side="customer" />
      <ErrorBanner error={record.error} />
      {status && <PaymentRecord job={job} />}
      <Stacked k={status ? statusText(job, status, "customer") : "payMarkDoneText"} className="block text-sm text-muted" />

      {canPay &&
        (current ? (
          <PaymentProgress
            paymentId={current}
            onSucceeded={() => void refreshJob()}
            onRetry={() => {
              setPaymentId(null);
              void latest.refetch();
            }}
          />
        ) : (
          <PayForm
            amountRwf={job.wageRwf}
            start={async (body) => (await api<{ payment: Payment }>(`/pay/jobs/${job.id}`, "POST", body)).payment}
            onStarted={(payment) => {
              seed(payment);
              setPaymentId(payment.id);
            }}
            extraChoices={[
              {
                key: "CASH",
                render: (name, checked, choose) => (
                  <ChoiceCard name={name} checked={checked} onChange={choose} icon={Banknote} label="payCash" text="payCashText" />
                ),
                action: (
                  <div className={`grid gap-2.5 ${hired ? "sm:grid-cols-2" : ""}`}>
                    {hired && (
                      <ActionButton k="payMarkDoneLater" tone="plain" busy={record.isPending && record.variables === "later"} disabled={record.isPending} onClick={() => record.mutate("later")} />
                    )}
                    <ActionButton
                      k={hired ? "payMarkDoneCash" : "payRecordCash"}
                      busy={record.isPending && record.variables === "cash"}
                      disabled={record.isPending}
                      onClick={() => record.mutate("cash")}
                    />
                  </div>
                ),
              },
            ]}
          />
        ))}
    </Panel>
  );
}

/** On the hired worker's job: following a payment made through INDEGE, or confirming or recording cash. */
export function WorkerPaymentPanel({ job }: { job: WorkerJob }) {
  const queryClient = useQueryClient();
  const workKey = useWorkKey();

  const refresh = async (updated?: WorkerJob) => {
    if (updated) queryClient.setQueryData([...workKey, "job", job.id], updated);
    await queryClient.invalidateQueries({ queryKey: workKey });
  };
  const received = useMutation({
    mutationFn: (paymentMethod?: "CASH") => api<{ job: WorkerJob }>(`/work/jobs/${job.id}/payment/received`, "POST", { paymentMethod }),
    onSuccess: ({ job: updated }) => refresh(updated),
    onError: () => refresh(),
  });
  const notReceived = useMutation({
    mutationFn: () => api<{ job: WorkerJob }>(`/work/jobs/${job.id}/payment/not-received`, "POST"),
    onSuccess: ({ job: updated }) => refresh(updated),
    onError: () => refresh(),
  });

  const status = paymentStatus(job);
  const ready = canFinish(job);
  if (!status && !ready) return null;

  const busy = received.isPending || notReceived.isPending;
  return (
    <Panel>
      <PanelHeading id="payment" status={status} side="worker" />
      <ErrorBanner error={received.error ?? notReceived.error} />
      {status && <PaymentRecord job={{ ...job, completedAt: job.completedAt ?? null }} />}
      <Stacked k={status ? statusText(job, status, "worker") : "payWorkerNotDone"} className="block text-sm text-muted" />

      {status === "TO_CONFIRM" && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => notReceived.mutate()}
            disabled={busy}
            className="min-h-12 rounded-xl bg-card text-sm font-bold text-danger ring-1 ring-danger/30 hover:bg-danger-soft disabled:opacity-60"
          >
            <Stacked k="payNotReceived" className="leading-tight" />
          </button>
          <ActionButton k="payYesReceived" busy={received.isPending} disabled={busy} onClick={() => received.mutate(undefined)} />
        </div>
      )}
      {(status === null || status === "UNPAID" || status === "DISPUTED") && (
        <ActionButton k="payIWasPaidCash" busy={received.isPending} disabled={busy} onClick={() => received.mutate("CASH")} />
      )}
    </Panel>
  );
}
