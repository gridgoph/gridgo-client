import { useEffect, useRef, useState } from "react";
import { Image, Text, View } from "react-native";

import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FileViewer, asItPrints } from "@/components/express/FileViewer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import * as api from "@/lib/api";
import { approvalDevice, APPROVAL_STATEMENT } from "@/lib/approvalProof";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { userFacingError } from "@/lib/copy";
import {
  EXPRESS_DOCUMENT_TYPES,
  expressFileProblem,
  expressWarnings,
  filePaper,
  filePlanSize,
  type ExpressPrint,
} from "@/lib/express";
import { pageImageSource, previewFile } from "@/lib/expressPreview";
import {
  needsReplacementAcknowledgement,
  replacementPriceLines,
  replacementRisk,
  replacementSlotNote,
  replacementRule,
  replacementQuoteText,
  replacementSendLabel,
} from "@/lib/expressReplacement";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import { EXPRESS_LIMIT_BYTES } from "@/lib/upload/limits";
import { startUpload } from "@/lib/upload/send";
import { apiErrorCode } from "@/lib/whoPrints";
import { PREVIEW_POLL_LIMIT, PREVIEW_POLL_MS, savedPrint } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { useExpressPageImage } from "@/hooks/useExpressPageImage";

type Quote = {
  preview: api.ExpressPreviewFile;
  file: api.ExpressDraftFile;
  price: api.ExpressReplacementQuote;
  key: string;
};

function replacementPrint(
  file: api.StoredFile,
  setting: api.ExpressPrintSetting,
  product?: string | null,
): ExpressPrint {
  const plans = (product ?? setting.productType) === "plans";
  const print = savedPrint(file, { ...setting, productType: plans ? "plans" : "documents", acceptedWarnings: [] });
  return {
    ...print,
    paper: filePaper(file.detected) ?? print.paper,
    planSize: filePlanSize(file.detected) ?? print.planSize,
    // Page selections belonged to the old artwork. Prepare all pages of the new upload.
    pageRange: null,
    colourMode:
      setting.colourMode === "choose"
        ? "auto"
        : setting.colourMode
          ? print.colourMode
          : setting.colour === "bw"
            ? "all_bw"
            : "auto",
    colourPages: "",
  };
}

type Props = {
  order: api.Order;
  onResult: (result: api.ExpressActionResult) => void;
  refresh: () => void;
  onDisabled: () => void;
};

export function ReplacementEditor({ order, onResult, refresh, onDisabled }: Props) {
  const lines = order.productionItems ?? [];
  const [lineId, setLineId] = useState(lines[0]?.id);
  const [file, setFile] = useState<api.StoredFile | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [retryPreview, setRetryPreview] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repriced, setRepriced] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const upload = useRef<api.UploadHandle | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      upload.current?.cancel();
    },
    [],
  );
  const settings = usePlatformSettings((state) => state.settings);
  const express = order.expressOrder;
  const setting = express?.printSettings?.[lines.findIndex((line) => line.id === lineId)];
  const print = file && setting ? replacementPrint(file, setting, express?.product?.type) : null;
  // The Plans size warning (gridgo-client#516) belongs to Preview; replacement keeps its own warnings.
  const warnings = file && print
    ? expressWarnings(file, print).filter((warning) => print.product !== "plans" || warning.code !== "paper_size_mismatch")
    : [];
  const price = quote?.price;
  const sendLabel = price && replacementSendLabel(price);
  const priceLines = price && replacementPriceLines(price);
  const quoteNote = price && replacementQuoteText(price);
  const risk = price && replacementRisk(price);
  const changesLeft = express?.fileReplacement?.changesLeft ?? 2;
  const slotNote = price ? replacementSlotNote(price, changesLeft) : null;
  const current = lines.find((line) => line.id === lineId);
  const currentPages = setting?.pages?.total;
  const source = pageImageSource(quote?.preview, 0);
  const pageImage = useExpressPageImage(source);
  const needsApproval =
    price?.mode === "resend" && price.quoteStatus !== "no_shop_price" && settings?.approvalProofRequired === true;
  const needsAck = price?.requiresPayment && needsReplacementAcknowledgement(settings, order);

  async function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(label);
    setError(null);
    try {
      await work(controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) {
        const changed =
          apiErrorCode(failure) === "express_file_replacement_quote_changed" ||
          apiErrorCode(failure) === "express_file_replacement_no_shop_price";
        if (failure instanceof api.ApiError && failure.status === 404 && apiErrorCode(failure) === "express_file_replacement_disabled") {
          onDisabled();
          return;
        }
        if (changed && quote && lineId) {
          // The prepared file is still good: ask for today's price again and show it.
          const stale = quote;
          setChecked(false);
          try {
            const fresh = await api.quoteExpressReplacement(order.id, { lineItemId: lineId, file: stale.file });
            if (!controller.signal.aborted) {
              setQuote({ ...stale, price: fresh, key: api.newIdempotencyKey() });
              setRepriced(true);
            }
          } catch {
            setQuote(null);
            setError("The price changed. Preview the file again before sending.");
          }
        } else if (changed) {
          setQuote(null);
          setChecked(false);
          setError("The price changed. Preview the file again before sending.");
        } else {
          setError(
            failure instanceof api.ApiError
              ? userFacingError(failure, "That did not go through. Try again.")
              : failure instanceof Error
                ? failure.message
                : "Try again.",
          );
        }
        if (failure instanceof api.ApiError && [404, 409].includes(failure.status) && !changed) refresh();
      }
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  function pick() {
    setRepriced(false);
    void run("Opening files…", async (signal) => {
      const picker = getDocumentPickerNative();
      if (!picker) throw new Error(FILE_PICKER_NEEDS_REBUILD);
      const picked = await picker.getDocumentAsync({
        type: EXPRESS_DOCUMENT_TYPES,
        multiple: false,
        copyToCacheDirectory: true,
      });
      const asset = picked.assets?.[0];
      if (picked.canceled || !asset || signal.aborted) return;
      setRetryPreview(false);
      setFile(null);
      setQuote(null);
      setChecked(false);
      setBusy("Uploading file…");
      upload.current = startUpload(asset, "artwork", undefined, { maxBytes: EXPRESS_LIMIT_BYTES });
      let stored: api.StoredFile;
      try {
        stored = await upload.current.done;
      } catch (failure) {
        throw new Error(artworkErrorMessage(failure));
      }
      if (signal.aborted) return;
      const problem = expressFileProblem(stored);
      if (problem) throw new Error(problem);
      setFile(stored);
    });
  }

  function prepare() {
    if (!print || !lineId) return;
    const input = previewFile({ ...print, acceptedWarnings: warnings.map((warning) => warning.code) });
    void run("Preparing preview…", async (signal) => {
      for (let i = 0; i < PREVIEW_POLL_LIMIT && !signal.aborted; i++) {
        const results = await api.prepareExpressPreview(
          { productType: print.product, files: [input], ...(retryPreview && i === 0 ? { retry: true } : {}) },
          signal,
        );
        const preview = results.find((row) => row.fileId === input.fileId);
        if (signal.aborted) return;
        if (preview?.status === "ready") {
          const preparedFile = { ...input, previewKey: preview.analysisKey };
          const result = await api.quoteExpressReplacement(order.id, { lineItemId: lineId, file: preparedFile });
          if (!signal.aborted) {
            setRepriced(false);
            setQuote({ preview, price: result, file: preparedFile, key: api.newIdempotencyKey() });
          }
          return;
        }
        if (preview?.status !== "pending") {
          setRetryPreview(true);
          throw new Error("GRIDGO could not prepare this file. Try another file or prepare it again.");
        }
        await new Promise((resolve) => setTimeout(resolve, PREVIEW_POLL_MS));
      }
      if (!signal.aborted) throw new Error("Your preview is still being prepared. Check again.");
    });
  }

  function send() {
    if (!quote || !lineId || ((needsAck || needsApproval) && !checked)) return;
    void run("Sending…", async (signal) => {
      const result = await api.sendExpressReplacement(
        order.id,
        {
          lineItemId: lineId,
          file: quote.file,
          ...(price?.quotedTotalMinor != null ? { expectedTotalMinor: price.quotedTotalMinor } : {}),
          ...(price?.quoteStatus === "no_shop_price" ? { confirmNoShopPrice: true } : {}),
          // A resend creates and immediately checks out a fresh version-one Express cart.
          ...(needsApproval
            ? {
                approval: { accepted: true, method: "one_tap", expectedCartVersion: 1, device: await approvalDevice() },
              }
            : {}),
          ...(needsAck ? { fileReplacementAcknowledged: true } : {}),
        },
        quote.key,
      );
      if (!signal.aborted) onResult(result);
    });
  }

  return (
    <View className="gap-3">
      {current && !file && (
        <View className="gap-1">
          <Text className="text-body text-text-secondary">
            Replacing {current.itemName}
            {currentPages ? ` · ${currentPages} ${currentPages === 1 ? "page" : "pages"}` : ""}
          </Text>
          <Text className="text-body text-text-primary">
            Choose the new file. You see its price before anything is sent to the shop.
          </Text>
        </View>
      )}
      {lines.length > 1 && (
        <View className="gap-2">
          <Text className="text-body font-bold text-text-primary">Which file are you replacing?</Text>
          {lines.map((line, i) => (
            <CheckboxRow
              key={line.id}
              label={`File ${i + 1} · ${line.itemName}`}
              checked={line.id === lineId}
              disabled={!!busy}
              onChange={() => {
                setLineId(line.id);
                setQuote(null);
                setChecked(false);
                setError(null);
              }}
            />
          ))}
        </View>
      )}
      <SecondaryButton label={file ? "Choose another file" : "Choose new file"} disabled={!!busy} onPress={pick} />
      {file && print && (
        <View className="gg-card gap-2">
          <Text className="text-body-lg font-bold text-text-primary">{file.originalFilename}</Text>
          <Text className="text-body text-text-secondary">
            {asItPrints(print)} · {print.copies} {print.copies === 1 ? "copy" : "copies"}
          </Text>
          {warnings.map((warning) => (
            <Text key={warning.code} className="text-caption text-text-secondary">
              {warning.message}
            </Text>
          ))}
          {quote && (
            <>
              {pageImage.view.kind === "image" && (
                <Image
                  source={{ uri: pageImage.view.uri }}
                  accessibilityLabel="First page of your replacement"
                  resizeMode="contain"
                  style={{ width: "100%", height: 160 }}
                  onError={pageImage.markUnrenderable}
                />
              )}
              {source && pageImage.view.kind === "loading" && (
                <Text className="text-caption text-text-muted">Loading page preview…</Text>
              )}
              <SecondaryButton label="View prepared pages" onPress={() => setViewing(true)} />
              <FileViewer
                open={viewing}
                onClose={() => setViewing(false)}
                file={file}
                print={print}
                prepared={quote.preview}
                views={null}
              />
            </>
          )}
        </View>
      )}
      {price && (
        <View className="gg-card gap-2" accessibilityLiveRegion="polite">
          {repriced && <Text className="text-caption font-bold text-text-primary">Price updated</Text>}
          {price.newUnitCount != null && price.product && (
            <Text className="text-body text-text-secondary">
              {price.oldUnitCount} → {price.newUnitCount} {price.product.unit}
              {price.newUnitCount === 1 ? "" : "s"}
            </Text>
          )}
          {priceLines && <Text className="text-h3 font-bold text-text-primary">{priceLines.heading}</Text>}
          {priceLines?.detail && <Text className="text-body text-text-primary">{priceLines.detail}</Text>}
          {quoteNote && <Text className="text-body text-text-primary">{quoteNote}</Text>}
        </View>
      )}
      {(risk || slotNote) && (
        <View className="gap-1">
          {risk && <Text className="text-body text-text-primary">{risk}</Text>}
          {slotNote && <Text className="text-caption text-text-secondary">{slotNote}</Text>}
        </View>
      )}
      {needsApproval && <CheckboxRow label={APPROVAL_STATEMENT} checked={checked} onChange={setChecked} />}
      {needsAck && <CheckboxRow label={replacementRule} checked={checked} onChange={setChecked} />}
      {error && (
        <Text accessibilityRole="alert" className="text-body text-error">
          {error}
        </Text>
      )}
      {busy && (
        <Text accessibilityLiveRegion="polite" className="text-body text-text-secondary">
          {busy}
        </Text>
      )}
      {file && !quote && (
        <PrimaryButton
          label={warnings.length ? "Accept warnings and preview" : "Preview file and price"}
          disabled={!!busy}
          onPress={prepare}
        />
      )}
      {sendLabel && (
        <PrimaryButton
          label={sendLabel}
          disabled={!!busy || (!!(needsAck || needsApproval) && !checked)}
          onPress={send}
        />
      )}
    </View>
  );
}
