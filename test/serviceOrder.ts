import type { StoredFile } from "@/lib/api";
import { startJob, type Deal, type PrintService, type Shop } from "@/lib/serviceOrder";

export const service: PrintService = {
  serviceId: "ap_flyers",
  symbol: "flyer",
  name: "Flyers",
  description: "One or two sides",
  readyLine: "Ready in two days",
  rates: [
    { clientBasePriceMinor: 7900, unit: "per box of 100" },
    { clientBasePriceMinor: 6500, unit: "per pack of 50" },
  ],
  quantityStep: 50,
  quantityUnit: "pcs",
  express: null,
  status: "open",
  perPage: false,
  formats: [
    {
      inputKind: "file",
      active: true,
      code: "pdf",
      displayName: "PDF",
      extensions: ["pdf"],
      mimeTypes: ["application/pdf"],
    },
  ],
  controls: [
    {
      key: "size",
      label: "Size",
      options: [
        { id: "a5", label: "A5" },
        { id: "a4", label: "A4" },
      ],
    },
  ],
};

export const file = {
  fileId: "art",
  originalFilename: "Sample.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  size: 4096,
  detected: { pageCount: 4 },
} as StoredFile;

export const job = { ...startJob(service), files: [{ file, formatCode: "pdf" }] };
export const shop: Shop = {
  supplierId: "shop",
  name: "Sample Press",
  catalogItemIds: [],
  address: "",
  location: { lat: 7, lng: 125 },
  distanceMeters: 300,
  rating: null,
  jobsAhead: 0,
  readyAt: "2099-01-01T18:00:00Z",
  busy: false,
  isNew: false,
  selectable: true,
  pickup: "office",
  deliveryAvailable: true,
  minimumOrderPieces: 50,
  acceptedCodes: ["pdf"],
  serviceId: service.serviceId,
  price: { totalMinor: 6600, printedPages: 0, perPageMinor: 0, perPageMixed: false },
};

export const waiting: Deal = {
  id: "request",
  version: 1,
  supplierId: shop.supplierId,
  status: "waiting",
  priceMode: "negotiable",
  fileChecked: false,
  readyAt: null,
  agreedMinor: null,
  events: [],
};

export const agreed: Deal = {
  ...waiting,
  status: "agreed",
  version: 2,
  readyAt: shop.readyAt,
  agreedMinor: 6600,
  fileChecked: true,
  payment: {
    totalMinor: 6600,
    dueMinor: 6600,
    clientItemSubtotalMinor: 6600,
    methods: ["qr", "cash"],
    held: false,
    pickup: "office",
    deliveryAddress: null,
    items: [
      { label: "Flyers", amountMinor: 6500 },
      { label: "Rush (agreed in chat)", amountMinor: 100 },
    ],
  },
};

export const expressJob = {
  ...job,
  service: { ...service, name: "Documents", quantityUnit: "copies", express: "documents" as const },
};

export const expressDeal: Deal = {
  ...agreed,
  supplierId: null,
  expiresAt: "2099-01-01T17:00:00Z",
  payment: { ...agreed.payment!, pickup: "shop", expressConfirmation: "current-preview" },
};
