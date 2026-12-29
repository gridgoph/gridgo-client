import type { ProfileService } from "@/lib/shopProfileRead";

export type CodeShop = {
  supplierId: string;
  name: string;
  closesAt: string | null;
  distanceMeters: number | null;
  services: Pick<ProfileService, "serviceKey" | "name" | "fromPriceMinor" | "unit" | "packageQty">[];
};

export type ShopResolution =
  | { code: string; status: "open"; shop: CodeShop }
  | { code: string; status: "unavailable"; nearest: CodeShop | null };

export function shopCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^([A-Za-z]{2})[- ]?(\d{4})$/.exec(value.trim());
  return match ? match[1].toUpperCase() + "-" + match[2] : null;
}

// A sign is data, never an arbitrary URL to visit.
const sign = /^https:\/\/gridgo\.talasora\.com\/s\/([^/?#]+)\/?$/i;
export function scannedCode(value: string) {
  return shopCode(sign.exec(value.trim())?.[1] ?? value);
}

export function shopIntent(path: string): string | null {
  const inside = path.replace(/^gridgoclient:\/\//, "/").replace(/^exps?:\/\/[^/]+\/--\//, "/");
  const match = sign.exec(path) ?? /^\/+s\/([^/?#]*)\/?$/.exec(inside);
  if (!match) return null;
  const code = shopCode(match[1]);
  return code ? "/scan?code=" + code : "/scan?unknown=1";
}

export function shopReferrer(value: string | null): string | null {
  if (!value) return null;
  const fields = new URLSearchParams(value);
  return shopCode(fields.get("shop") ?? fields.get("shopCode") ?? fields.get("shop_code"));
}
