import { useMutation } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { ErrorBanner } from "../components/Form";
import { Dual, Stacked } from "../components/Text";
import { api } from "../lib/api";
import { usePayment } from "../lib/billing";
import { formatRwf } from "../lib/jobs";

/**
 * Stands in for a card provider's payment page while the backend uses its test provider. No card
 * details are asked for, and no money moves. With a real provider, payers never come here.
 */
export function TestCardCheckout() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const payment = usePayment(id);

  const answer = useMutation({
    mutationFn: (choice: "approve" | "decline") => api(`/pay/test-card/${id}/${choice}`, "POST", {}),
    onSuccess: () => navigate(`/pay/${id}`, { replace: true }),
  });

  return (
    <AuthLayout title="testCardTitle">
      <div className="space-y-4">
        <div className="flex items-start gap-2 rounded-xl bg-secondary-soft p-3 text-sm text-secondary-dark">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <Stacked k="testCardText" className="font-medium" />
        </div>
        <ErrorBanner error={answer.error ?? payment.error} />
        {payment.data && <p className="text-center font-display text-3xl font-extrabold text-primary">{formatRwf(payment.data.amountRwf)}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => answer.mutate("decline")}
            disabled={answer.isPending}
            className="min-h-12 rounded-xl bg-card text-sm font-bold text-danger ring-1 ring-danger/30 hover:bg-danger-soft disabled:opacity-60"
          >
            <Dual k="testCardDecline" rwClassName="font-medium" />
          </button>
          <button
            type="button"
            onClick={() => answer.mutate("approve")}
            disabled={answer.isPending}
            className="min-h-12 rounded-xl bg-primary text-sm font-extrabold text-on-fill hover:bg-primary-dark disabled:opacity-60"
          >
            <Dual k="testCardApprove" rwClassName="font-medium text-on-fill/75" />
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
