import { StepProgress } from "@/components/StepProgress";
import { REFUND_STAGES, refundStageIndex } from "@/lib/refunds";

/** Approval and payout are separate milestones. */
export function RefundStageRail({ status }: { status: string }) {
  const currentIndex = refundStageIndex(status);
  return currentIndex == null ? null : (
    <StepProgress labels={REFUND_STAGES} currentIndex={currentIndex} name="Refund stage" />
  );
}
