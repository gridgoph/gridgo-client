import type { Control, Job, PrintService } from "@/lib/serviceOrder";

// This route requires uploaded artwork and offers delivery or office pickup.
// An in-person photo session cannot be fulfilled by either option.
export function availableOptions(group: Control) {
  return group.key === "box"
    ? group.options.filter((o) => !o.id.split(".").includes("shoot_in_shop") && !/shoot in shop/i.test(o.label))
    : group.options;
}

export function minimumQuantity({ service, specs }: Pick<Job, "service" | "specs">) {
  const box = service.controls.find((g) => g.key === "box")?.options.find((o) => o.id === specs.box);
  const minimum = box?.minimumOrderPieces;
  const step = service.quantityStep;
  return minimum && Number.isSafeInteger(minimum) && minimum > step ? Math.ceil(minimum / step) * step : step;
}

export function quantityUnit(service: PrintService, quantity: number) {
  if (service.express || service.perPage) return quantity === 1 ? "copy" : "copies";
  const unit = service.rates[0]?.unit?.trim().toLowerCase() ?? "";
  const single = service.rates.every((rate) => rate.unit === service.rates[0].unit) &&
    /^per (sheet|shirt|set|piece|card|print|roll|ream)$/.exec(unit)?.[1];
  if (single) return quantity === 1 ? single : single + "s";
  return service.quantityUnit === "pcs" && quantity === 1 ? "pc" : service.quantityUnit;
}

// The catalogue labels its axes in extra / row / column order. Keep
// unrecognized tables on their original control rather than guessing.
const axes: Record<string, string[]> = {
  ap_document_printing: ["Colour", "Size"],
  ap_plans: ["Print type", "Size"],
  ap_id_photos: ["Size", "Photo"],
  ap_flyers: ["Size", "Print sides"],
  ap_brochures: ["Fold", "Paper"],
  ap_business_cards: ["Finish", "Print sides"],
  ap_stickers: ["Size", "Paper", "Finish"],
  ap_shirts: ["Shirt", "Print sides"],
};

type ChoiceGroup = {
  key: string;
  label: string;
  options: { label: string; detail?: string; selected: boolean; id: string }[];
};

// The server accepts one complete box ID. Each choice narrows later axes to
// actual boxes, preserving other answers where that combination exists.
export function choiceGroups(job: Job): ChoiceGroup[] {
  return job.service.controls.flatMap((control) => {
    const options = availableOptions(control);
    const selected = job.specs[control.key];
    const titles = axes[job.service.serviceId] ?? (job.service.express === "documents" ? axes.ap_document_printing :
      job.service.express === "plans" ? axes.ap_plans : undefined);
    const boxes = options.map((option) => ({ ...option, parts: option.label.split(/\s+[·/]\s+/) }));
    const current = boxes.find((box) => box.id === selected);
    if (control.key !== "box" || !titles || !current || current.parts.length !== titles.length ||
      boxes.some((b) => b.parts.length !== current.parts.length) ||
      new Set(boxes.map((b) => b.label)).size !== boxes.length) {
      return [{ ...control, options: options.map((o) => ({ ...o, selected: o.id === selected })) }];
    }
    return current.parts.map((part, index) => {
      const eligible = boxes.filter((box) => current.parts.slice(0, index).every((v, i) => box.parts[i] === v));
      const values = [...new Set(eligible.map((box) => box.parts[index]))];
      return {
        key: control.key,
        label: titles[index],
        options: values.map((label) => {
          const matches = eligible.filter((box) => box.parts[index] === label);
          const next = matches.find((box) => box.parts.every((v, i) => i === index || current.parts[i] === v)) ?? matches[0];
          return { id: next.id, label, selected: part === label };
        }),
      };
    });
  });
}

export function selectOption(job: Job, key: string, value: string): Job {
  const next = { ...job, specs: { ...job.specs, [key]: value } };
  return { ...next, quantity: Math.max(job.quantity, minimumQuantity(next)) };
}
