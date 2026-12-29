/**
 * Source of truth for the design catalog. Screens import their individual
 * components directly so opening one screen never loads the whole collection.
 */
import type { ComponentProps, ComponentType } from "react";

import { Bell, CheckBadge, FrontDoor, Loupe, MailerFront, PrintArt, QrSlip, Scooter } from "@/components/onboarding/art";
import { EmptyCheckoutArt } from "@/components/EmptyCheckoutArt";
import { GridgoMark } from "@/components/GridgoLogo";
import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { PrintSticker } from "@/components/PrintSticker";
import { PrintTimingArt, PrintTimingIcon } from "@/components/PrintTimingArt";
import { QuickActionArrow, QuickActionIcon, QuickActionProgress } from "@/components/QuickActionIcon";
import { FoldedPaperButton, TabSticker } from "@/components/TabSticker";
import { FacebookMark } from "@/components/auth/FacebookButton";
import { GoogleMark } from "@/components/auth/GoogleButton";
import { PixelStar, RooftopSignIcon, ScooterIcon } from "@/components/quest/QuestKit";

import { RatingStar } from "./RatingStar";
import { SignInArt } from "./SignInArt";
import { ShirtTemplate } from "./ShirtTemplate";
import { AppearancePreview } from "./AppearancePreview";
import { ExpressLayoutGlyph, PlanGlyph } from "./ExpressGlyph";
import { CutoffGlyph, LayoutGlyph } from "./LayoutGlyph";
import { CompletedMark, SlipMark } from "./OrderMarks";

// A missing name is a type error when a component adds another icon.
const tabs = {
  home: "Home", orders: "Orders", notifications: "Alerts", account: "Account",
} satisfies Record<ComponentProps<typeof TabSticker>["name"], string>;

const actions = {
  start: "New print", scan: "Scan shop QR", chat: "Chat", track: "Track order", reorder: "Reorder",
  quote: "Get a quote", report: "Report a problem", missions: "Founding User",
} satisfies Record<ComponentProps<typeof QuickActionIcon>["name"], string>;

const categories = {
  megaphone: "Marketing", shirt: "Merch & events", award: "Awards & signage",
  box: "Prototyping", book: "Documents", sheet: "Other prints",
} satisfies Record<ComponentProps<typeof HomeCategoryIcon>["glyph"], string>;

const stickers = {
  members: "Organization members", invite: "Member invite", events: "Organization events",
  email: "Sign-in email", key: "Password", receipt: "Order receipt", signature: "Signature",
  bag: "Shopping bag", search: "Search", light: "Light mode", dark: "Dark mode",
  wallet: "Wallet", id: "ID card", pin: "Saved places", folder: "My files", gift: "Invite a friend",
  building: "Organization", settings: "Settings", priorities: "Match preferences", shield: "Privacy",
  sample: "Print sample", clock: "Open now", tour: "Replay tour", document: "Document", booklet: "Booklet", hardbound: "Hardbound",
  sound: "App sounds", swatches: "Exact colours", layers: "Layers", certificate: "Certificate", photo: "Photo",
} satisfies Record<ComponentProps<typeof PrintSticker>["name"], string>;

const layouts = {
  fit_to_paper: "Fit to paper", actual_size_centered: "Actual size · centered",
  actual_size_original_position: "Actual size · original",
} satisfies Record<ComponentProps<typeof LayoutGlyph>["layout"] | ComponentProps<typeof ExpressLayoutGlyph>["layout"], string>;

const plans = {
  whiteprint: "Whiteprint", blue_ink: "Blue ink", blue_paper: "Blue paper",
} satisfies Record<ComponentProps<typeof PlanGlyph>["type"], string>;

const prints = {
  sticker: "Sticker", tarp: "Tarpaulin", document: "Documents", shirt: "Shirt", award: "Award", box: "Box",
} satisfies Record<ComponentProps<typeof PrintArt>["kind"], string>;

const timing = { soon: "As soon as possible", regular: "Plan for later" } satisfies Record<ComponentProps<typeof PrintTimingIcon>["answer"], string>;
const appearance = { light: "Day", dark: "Night", system: "System" } satisfies Record<ComponentProps<typeof AppearancePreview>["theme"], string>;

function entries<T extends Record<string, string>>(set: T) {
  return Object.entries(set) as [keyof T & string, string][];
}

function family<P extends object>(source: string, Component: ComponentType<P>) {
  return (title: string, props: P, state = "") => ({ title, state, source, Component, props });
}

const print = family("onboarding/art", PrintArt);
const tab = family("TabSticker", TabSticker);
const paper = family("TabSticker", FoldedPaperButton);
const action = family("QuickActionIcon", QuickActionIcon);
const arrow = family("QuickActionIcon", QuickActionArrow);
const progress = family("QuickActionIcon", QuickActionProgress);
const category = family("HomeCategoryIcon", HomeCategoryIcon);
const sticker = family("PrintSticker", PrintSticker);
const preview = family("icons/AppearancePreview", AppearancePreview);
const layoutIcon = family("icons/LayoutGlyph", LayoutGlyph);
const expressLayout = family("icons/ExpressGlyph", ExpressLayoutGlyph);
const plan = family("icons/ExpressGlyph", PlanGlyph);
const reviewStar = family("icons/RatingStar", RatingStar);
const star = family("quest/QuestKit", PixelStar);

export const iconLibrary = {
  Navigation: [
    ...entries(tabs).flatMap(([name, label]) => [
      tab(label, { name, focused: true }, "Active"),
      tab(label, { name, focused: false }, "Inactive"),
    ]),
    paper("Quick actions", { expanded: false }, "Closed"),
    paper("Quick actions", { expanded: true }, "Open"),
  ],
  Categories: entries(categories).flatMap(([glyph, label]) => [
    category(label, { glyph, express: false }),
    ...((glyph === "book" || glyph === "sheet") ? [category(label, { glyph, express: true }, "Express")] : []),
  ]),
  Stickers: entries(stickers).map(([name, label]) => sticker(label, { name })),
  "Quick actions": [
    ...entries(actions).flatMap(([name, label]) => [
      action(label, { name, disabled: false }),
      action(label, { name, disabled: true }, "Disabled"),
    ]),
    arrow("Next", { primary: true }), arrow("Chevron", { primary: false }),
    progress("Mission progress", { done: 3, total: 5 }),
  ],
  Appearance: entries(appearance).map(([theme, label]) => preview(label, { theme })),
  "Print story": [
    ...entries(prints).map(([kind, label]) => print(label, { kind })),
    ...Object.entries({ Bell, CheckBadge, FrontDoor, Loupe, MailerFront, QrSlip, Scooter }).map(([name, Component]) =>
      family("onboarding/art", Component)(name, {})),
  ],
  Feedback: [
    reviewStar("Review star", { filled: false }, "Empty"),
    reviewStar("Review star", { filled: true }, "Filled"),
  ],
  Printing: [
    family("icons/ShirtTemplate", ShirtTemplate)("Shirt mockup", {}),
    ...entries(timing).map(([answer, label]) => family("PrintTimingArt", PrintTimingIcon)(label, { answer })),
    ...entries(layouts).flatMap(([layout, label]) => [
      layoutIcon(label, { layout, selected: false }),
      layoutIcon(label, { layout, selected: true }, "Selected"),
      expressLayout(label, { layout, color: "#747474" }, "Express"),
    ]),
    ...entries(plans).map(([type, label]) => plan(label, { type, color: "#747474" })),
    family("icons/LayoutGlyph", CutoffGlyph)("Outside paper", {}),
    family("PrintTimingArt", PrintTimingArt)("Print timing", {}),
    family("EmptyCheckoutArt", EmptyCheckoutArt)("Empty checkout", {}),
  ],
  Quest: [
    family("quest/QuestKit", ScooterIcon)("Delivery scooter", { size: 24, color: "#FFDE58" }),
    family("quest/QuestKit", RooftopSignIcon)("Rooftop sign", { size: 24, color: "#FFDE58" }),
    star("Pixel star", { cell: 4, color: "#FFDE58" }),
  ],
  Identity: [
    family("icons/SignInArt", SignInArt)("Sign in", {}),
    family("GridgoLogo", GridgoMark)("GRIDGO", {}),
    family("icons/OrderMarks", CompletedMark)("Job complete", { size: 44 }),
    family("icons/OrderMarks", SlipMark)("Receipt", {}),
    family("auth/GoogleButton", GoogleMark)("Google", {}),
    family("auth/FacebookButton", FacebookMark)("Facebook", {}),
  ],
};
