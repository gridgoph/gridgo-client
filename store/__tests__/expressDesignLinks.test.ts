import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { checkKey, linkVerdict } from "@/lib/designLink";
import {
  EXPRESS_LINK_FIELD,
  EXPRESS_LINK_FORMATS,
  expressLinksOffered,
  expressOrderLinks,
  withExpressLinks,
} from "@/lib/expressDesignLinks";
import { commitExpressLink } from "@/components/express/ExpressLinks";
import { useDesignLink } from "@/store/designLink";
import { askPriceBody, draftBody, expressChoices, useExpress } from "@/store/express";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, checkArtworkLink: jest.fn(), createExpressDraft: jest.fn() };
});

const FILE: api.StoredFile = {
  fileId: "file_1",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 4, pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 },
} as api.StoredFile;

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const CANVA = "https://www.canva.com/design/DAF1/view";
const LINK: api.ArtworkLink = { formatCode: "canva_link", url: CANVA };

const SHOP = {
  supplierId: "shop_1",
  catalogItemIds: ["item_1"],
  name: "Corner Print",
  selectable: true,
} as api.ExpressShop;

function check(overrides: Partial<api.ArtworkLinkCheck>): api.ArtworkLinkCheck {
  return { ok: false, reachable: true, httpStatus: 200, provider: "canva", access: "unknown", message: "", ...overrides };
}

function seed(overrides: Partial<ReturnType<typeof useExpress.getState>> = {}) {
  useExpress.setState({
    files: [FILE],
    prints: [defaultPrint(FILE)],
    place: HOME,
    step: "pay",
    printVersion: 1,
    whoPrints: "off",
    supplierId: "shop_1",
    chosenShop: SHOP,
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  useExpress.getState().reset();
  useDesignLink.getState().reset();
});

describe("which GRIDGO takes links on Express", () => {
  it("only one that says so; an older one ignores the field, so it is never offered there", () => {
    expect(expressLinksOffered({ expressDesignLinks: true })).toBe(true);
    expect(expressLinksOffered({})).toBe(false);
    expect(expressLinksOffered(null)).toBe(false);
  });
});

describe("the draft body", () => {
  it("sends a file alone exactly as before", () => {
    seed();
    const body = draftBody(useExpress.getState());
    expect(body?.files[0]).not.toHaveProperty("artworkLinks");
  });

  it("sends the order's links on the first file, beside it", () => {
    const second = { ...FILE, fileId: "file_2" };
    seed({ files: [FILE, second], prints: [defaultPrint(FILE), defaultPrint(second)], links: [LINK] });
    const body = draftBody(useExpress.getState());
    expect(body?.files[0]).toMatchObject({ fileId: "file_1", artworkLinks: [LINK] });
    expect(body?.files[1]).not.toHaveProperty("artworkLinks");
  });

  it("never sends them with an Ask price request, which keeps no link (review of #594, F1)", () => {
    seed({ links: [LINK], printVersion: 1 });
    const body = askPriceBody(useExpress.getState(), { ...SHOP, askPrice: true } as unknown as api.ExpressShop);
    expect(body).not.toBeNull();
    expect(body?.files[0]).not.toHaveProperty("artworkLinks");
  });

  it.each([
    ["A3", { paper: "a3" as const }],
    ["plans", { product: "plans" as const }],
  ])("keeps them on a priced %s draft, which GRIDGO takes them on (re-check of #594, N1)", (_name, print) => {
    seed({ prints: [{ ...defaultPrint(FILE), ...print }], links: [LINK] });
    expect(draftBody(useExpress.getState())?.files[0]).toMatchObject({ artworkLinks: [LINK] });
  });

  it("needs a file: links alone make no draft, since Express prices from the file's pages", () => {
    seed({ files: [], prints: [], links: [LINK] });
    expect(draftBody(useExpress.getState())).toBeNull();
    expect(withExpressLinks([], [LINK])).toEqual([]);
  });

  it("a new set of links is a new draft, and no links keeps every older key", () => {
    seed();
    const without = choicesKey(expressChoices(useExpress.getState()));
    expect(choicesKey(expressChoices({ ...useExpress.getState(), links: [] }))).toBe(without);
    useExpress.getState().addLink(LINK);
    expect(choicesKey(expressChoices(useExpress.getState()))).not.toBe(without);
  });
});

describe("the links a placed order carries", () => {
  it("reads each item's links once, from attachments where GRIDGO sends them", () => {
    const other: api.ArtworkLink = { formatCode: "google_drive", url: "https://drive.google.com/file/d/abc/view" };
    expect(
      expressOrderLinks({
        productionItems: [
          { artworkLinks: [LINK] },
          { artworkLinks: [LINK, other] },
          { artworkAttachments: [{ kind: "file", fileId: "file_1" }, { kind: "link", ...other }] } as api.ProductionItem,
        ],
      }),
    ).toEqual([LINK, other]);
    expect(expressOrderLinks({})).toEqual([]);
  });
});

describe("pasting a link", () => {
  it("keeps a public Canva link on the order and empties the field", async () => {
    jest.mocked(api.checkArtworkLink).mockResolvedValue(check({ ok: true, access: "public_view" }));
    useDesignLink.getState().setDraft(EXPRESS_LINK_FIELD, CANVA);
    await commitExpressLink(CANVA);
    expect(useExpress.getState().links).toEqual([LINK]);
    expect(useDesignLink.getState().drafts[EXPRESS_LINK_FIELD]).toBe("");
  });

  it("keeps the full design address a Canva short link resolves to", async () => {
    jest
      .mocked(api.checkArtworkLink)
      .mockResolvedValue(check({ ok: true, access: "public_view", url: CANVA, formatCode: "canva_link" }));
    await commitExpressLink("https://canva.link/abc123");
    expect(useExpress.getState().links).toEqual([LINK]);
    expect(linkVerdict(useDesignLink.getState().checks[checkKey(LINK)])?.title).toBe(
      "Anyone with the link can view it",
    );
  });

  it("refuses a private Canva link with the regular artwork step's words", async () => {
    jest.mocked(api.checkArtworkLink).mockResolvedValue(check({ access: "sign_in_required", httpStatus: 401 }));
    await commitExpressLink(CANVA);
    expect(useExpress.getState().links).toEqual([]);
    const verdict = linkVerdict(useDesignLink.getState().checks[checkKey(LINK)]);
    expect(verdict).toMatchObject({ title: "This link is private", blocks: true });
    expect(verdict?.body).toBe(
      "In the Share menu, set access to Anyone with the link, then paste it again. Or upload the file instead.",
    );
  });

  it("refuses a Canva link with nothing behind it", async () => {
    jest.mocked(api.checkArtworkLink).mockResolvedValue(check({ access: "not_found", httpStatus: 404 }));
    await commitExpressLink(CANVA);
    expect(useExpress.getState().links).toEqual([]);
    expect(linkVerdict(useDesignLink.getState().checks[checkKey(LINK)])?.title).toBe("We couldn't open this link");
  });

  it("takes Drive, Dropbox and WeTransfer links under their own codes", () => {
    expect(EXPRESS_LINK_FORMATS.map((format) => format.code)).toEqual([
      "canva_link",
      "google_drive",
      "dropbox",
      "we_transfer",
      "other_link",
    ]);
  });

  it("does not keep the same link twice", () => {
    expect(useExpress.getState().addLink(LINK)).toBeNull();
    expect(useExpress.getState().addLink(LINK)).toBe("This link is already on your order.");
    expect(useExpress.getState().links).toHaveLength(1);
  });

  it("a new Express order starts with no links and an empty field", () => {
    useExpress.getState().addLink(LINK);
    useDesignLink.getState().setDraft(EXPRESS_LINK_FIELD, CANVA);
    useExpress.getState().reset();
    expect(useExpress.getState().links).toEqual([]);
    expect(useDesignLink.getState().drafts[EXPRESS_LINK_FIELD]).toBe("");
  });
});
