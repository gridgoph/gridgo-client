import { useEffect, useMemo, useRef, useState } from "react";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";

/** Let a series of taps on the map settle before pricing it. */
const PREVIEW_SETTLE_MS = 400;
type PriceRequest = { orderId: string; version: number; lat: number; lng: number; attempt: number };
type Result =
  | { key: PriceRequest; preview: api.DeliveryPinPreview }
  | { key: PriceRequest; error: string; refreshOrder: boolean };

/** Price only a valid, changed destination. A retry may have exactly the same coordinates. */
export function useDeliveryPinPreview(orderId: string, version: number | null, point: api.DeliveryPinPoint | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const lat = point?.lat;
  const lng = point?.lng;
  const label = point?.label;
  const latestLabel = useRef(label);
  // The API requires a label, but prices by location. Editing the landmark
  // alone should not make the client wait for another price.
  useEffect(() => { latestLabel.current = label; }, [label]);

  // A point that becomes invalid and then valid again starts a new request,
  // even if the coordinates match an earlier successful response.
  const key = useMemo(() => lat != null && lng != null && version != null
    ? { orderId, version, lat, lng, attempt }
    : null, [orderId, version, lat, lng, attempt]);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      if (!latestLabel.current) return;
      try {
        const preview = await api.previewDeliveryPin(key.orderId, { lat: key.lat, lng: key.lng, label: latestLabel.current });
        if (!cancelled) setResult({ key, preview });
      } catch (caught) {
        if (cancelled) return;
        setResult({
          key,
          error: userFacingError(caught, "Couldn’t check the delivery fee."),
          refreshOrder: caught instanceof api.ApiError && caught.status === 409,
        });
      }
    }, PREVIEW_SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [key]);

  const current = result?.key === key ? result : null;
  return {
    preview: current && "preview" in current ? current.preview : null,
    failure: current && "error" in current ? current : null,
    retry: () => setAttempt((n) => n + 1),
  };
}
