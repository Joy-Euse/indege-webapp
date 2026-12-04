import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { homePathFor, useAuth } from "../auth/AuthContext";
import { AuthLayout } from "../components/AuthLayout";
import { ErrorBanner } from "../components/Form";
import { PaymentProgress } from "../components/PayParts";
import { Dual } from "../components/Text";
import { type Payment, usePayment } from "../lib/billing";

/** Where card payers come back to from the payment page. Shows how the payment went, then moves on. */
export function PayReturn() {
  const { id = "" } = useParams();
  const { state, reloadSession } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const payment = usePayment(id);
  const [finishError, setFinishError] = useState<unknown>(null);

  const nextPath = (paid: Payment | undefined) => {
    if (paid?.purpose === "JOB_WAGE" && paid.jobId) return `/customer/jobs/${paid.jobId}`;
    return state.user ? homePathFor(state.user) : "/";
  };

  const finish = async (paid: Payment) => {
    try {
      // The sign-up fee changes what the account may do, so it needs a new access token.
      if (paid.purpose === "SIGNUP_FEE") {
        const user = await reloadSession();
        await queryClient.invalidateQueries();
        navigate(homePathFor(user), { replace: true });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["jobs"] });
    } catch (error) {
      setFinishError(error);
    }
  };

  const back = payment.data?.purpose === "SIGNUP_FEE" ? "/join/pay" : nextPath(payment.data);

  return (
    <AuthLayout title="payTitle">
      <div className="space-y-4">
        <ErrorBanner error={finishError} />
        <PaymentProgress
          paymentId={id}
          onSucceeded={(paid) => void finish(paid)}
          onRetry={() => navigate(back, { replace: true })}
          successAction={
            <Link
              to={nextPath(payment.data)}
              className="flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-on-fill shadow-sm hover:bg-primary-dark"
            >
              <Dual k={payment.data?.purpose === "JOB_WAGE" ? "payBackToJob" : "payContinue"} rwClassName="font-medium text-on-fill/75" />
            </Link>
          }
        />
      </div>
    </AuthLayout>
  );
}
