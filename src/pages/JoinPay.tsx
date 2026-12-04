import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { homePathFor, useAuth } from "../auth/AuthContext";
import { AuthLayout } from "../components/AuthLayout";
import { ErrorBanner } from "../components/Form";
import { LoadError, Loading } from "../components/JobParts";
import { PayForm, PaymentProgress, useSeedPayment } from "../components/PayParts";
import { Dual, Stacked } from "../components/Text";
import { api } from "../lib/api";
import { type Payment, useSignupStatus } from "../lib/billing";
import { formatRwf } from "../lib/jobs";

/** After confirming their number, a new account pays the one-time sign-up fee before anything else. */
export function JoinPay() {
  const { state, logout, reloadSession } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const seed = useSeedPayment();
  const status = useSignupStatus();
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [finishError, setFinishError] = useState<unknown>(null);

  if (state.status !== "authenticated") return null;
  if (!state.user.signupFeeDue) return <Navigate to={homePathFor(state.user)} replace />;

  // A payment started earlier, for example before reloading the page, is picked up again.
  const waiting = status.data?.payment?.status === "PENDING" ? status.data.payment.id : null;
  const current = paymentId ?? waiting;

  const finish = async () => {
    try {
      const user = await reloadSession();
      await queryClient.invalidateQueries();
      navigate(homePathFor(user), { replace: true });
    } catch (error) {
      setFinishError(error);
    }
  };

  return (
    <AuthLayout
      title="joinPayTitle"
      intro={<Stacked k="joinPayIntro" />}
      footer={
        <p className="text-center text-sm">
          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-11 font-bold text-secondary-dark underline underline-offset-2 hover:text-ink"
          >
            <Dual k="joinPayLogOut" rwClassName="font-medium" />
          </button>
        </p>
      }
    >
      {status.isPending && <Loading />}
      {status.isError && <LoadError error={status.error} onRetry={() => void status.refetch()} />}
      {status.isSuccess && (
        <div className="space-y-5">
          <div className="rounded-xl bg-surface p-4 text-center">
            <p className="text-xs font-semibold text-muted">
              <Dual k="joinPayFee" rwClassName="font-normal" />
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold text-primary">{formatRwf(status.data.feeRwf)}</p>
          </div>
          <ErrorBanner error={finishError} />
          {current ? (
            <PaymentProgress paymentId={current} onSucceeded={() => void finish()} onRetry={() => {
              setPaymentId(null);
              void status.refetch();
            }} />
          ) : (
            <PayForm
              amountRwf={status.data.feeRwf}
              start={async (body) => (await api<{ payment: Payment }>("/pay/signup", "POST", body)).payment}
              onStarted={(payment) => {
                seed(payment);
                setPaymentId(payment.id);
              }}
            />
          )}
        </div>
      )}
    </AuthLayout>
  );
}
