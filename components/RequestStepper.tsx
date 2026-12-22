import { StepProgress } from "@/components/StepProgress";
import { REQUEST_STEPS } from "@/lib/requestValidation";

export type StepperStep = { id: string; label: string };

type Props = {
  currentIndex: number;
  steps?: readonly StepperStep[];
};

/** Print requests and applications have different step counts and share the same progress cue. */
export function RequestStepper({ currentIndex, steps = REQUEST_STEPS }: Props) {
  return <StepProgress labels={steps.map((step) => step.label)} currentIndex={currentIndex} />;
}
