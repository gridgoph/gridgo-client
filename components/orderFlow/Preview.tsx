import { choiceGroups, minimumQuantity, quantityUnit, selectOption } from "@/lib/serviceOptions";
import { Image } from "expo-image";
import { Check, Keyboard, Maximize2, Minus, Plus, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { FormScreen } from "@/components/FormScreen";
import { Screen } from "@/components/Screen";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import type { Flow } from "@/hooks/useServiceOrder";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { filePageCount } from "@/lib/express";
import { pinPesos } from "@/lib/printerMap";
import { orderedQuantity, shopAvailable, type Job } from "@/lib/serviceOrder";
import { BigNotice } from "./BigOrder";
import { Action, Bar, ErrorLine, fileDetails, Steps } from "./Common";

export function ArtworkPreview({ file }: { file: StoredFile }) {
  const colors = useThemeColors();
  // A resumed request includes page counts but omits the PDF preview
  // record. Let the shared viewer read the full metadata before signing.
  const needsMetadata = file.detectedContentType === "application/pdf" && !file.preview;
  const art = useArtworkImage(file.fileId, needsMetadata ? undefined : file);
  const [full, expand] = useState(false);
  const pages = filePageCount(file);
  const picture = art.uri ? (
    <Image
      source={{ uri: art.uri }}
      style={{ flex: 1, width: "100%" }}
      accessibilityLabel={file.originalFilename}
      contentFit="contain"
      onError={art.markUnrenderable}
    />
  ) : (
    <View className="flex-1 items-center justify-center">
      <Text className="text-body text-text-secondary">
        {art.view.kind === "loading" ? "Loading preview…" : "Preview unavailable"}
      </Text>
      {art.unavailable && (
        <Pressable
          accessibilityRole="button"
          className="min-h-11 justify-center"
          disabled={art.retryBlocked}
          onPress={art.retry}
        >
          <Text className="text-button text-text-primary">Retry</Text>
        </Pressable>
      )}
    </View>
  );
  return (
    <View className="gap-2 rounded-card border border-outline bg-surface p-3">
      <View style={{ height: 172 }}>{picture}</View>
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
            {file.originalFilename}
          </Text>
          <Text className="text-caption text-text-muted">
            {pages && pages > 1 ? "Page 1 of " + pages : fileDetails(file)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Expand preview"
          onPress={() => expand(true)}
          className="gg-touch items-center justify-center rounded-pill bg-action-yellow"
        >
          <Maximize2 color={colors.actionYellowOn} size={19} />
        </Pressable>
      </View>
      <Modal visible={full} onRequestClose={() => expand(false)}>
        <Screen>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close preview"
            className="gg-touch self-end items-center justify-center"
            onPress={() => expand(false)}
          >
            <X color={colors.textPrimary} />
          </Pressable>
          {picture}
          <ErrorLine text={art.openError ?? ""} />
          <Pressable accessibilityRole="button" className="gg-btn-secondary m-4" onPress={art.openFile}>
            <Text className="text-button text-text-primary">Open original file</Text>
          </Pressable>
        </Screen>
      </Modal>
    </View>
  );
}

export function Preview({ flow, job }: { flow: Flow; job: Job }) {
  const c = useThemeColors();
  const input = useRef<TextInput>(null);
  const { service, quantity } = job;
  const step = service.quantityStep;
  const minimum = minimumQuantity(job);
  const express = !!service.express;
  const totals = flow.shops?.filter(shopAvailable).map((s) => s.price.totalMinor) ?? [];
  const low = Math.min(...totals);
  const high = Math.max(...totals);
  const set = (next: number) => flow.change({ ...job, quantity: next });
  const valid = !!orderedQuantity(job);
  return (
    <FormScreen
      contentContainerStyle={{ padding: 16, gap: 12 }}
      overlay={flow.trigger && <BigNotice flow={flow} hit={flow.trigger} />}
      footer={
        <Bar>
          <ErrorLine text={flow.error} retry={flow.over ? flow.findShops : flow.retry} />
          <View className="flex-row items-center gap-3">
            {!express && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: flow.approved }}
                className="min-h-11 flex-row items-center gap-2"
                disabled={flow.busy}
                onPress={() => flow.approve(!flow.approved)}
              >
                <View
                  className={
                    flow.approved
                      ? "h-8 w-8 items-center justify-center rounded-pill bg-action-yellow"
                      : "h-8 w-8 rounded-pill border border-outline"
                  }
                >
                  {flow.approved && <Check size={18} color={c.actionYellowOn} />}
                </View>
                <Text className="text-body font-bold text-text-primary">Looks right</Text>
              </Pressable>
            )}
            <View className="flex-1">
              {!!totals.length && (
                <Text className="text-caption text-text-muted">
                  Est. {pinPesos(low)}
                  {high > low && "–" + pinPesos(high)}
                </Text>
              )}
            </View>
            {!flow.over && (
              <Text className="text-caption text-text-secondary">
                {flow.shops ? (flow.shops.length === 1 ? "1 shop fits" : flow.shops.length + " shops fit") : flow.preparing ? "Preparing pages…" : valid && !flow.error ? "Checking…" : ""}
              </Text>
            )}
          </View>
          <Action
            title="Choose who prints it"
            onPress={flow.findShops}
            disabled={(!express && !flow.approved) || !valid || flow.busy || (!flow.over && !flow.shops)}
          />
        </Bar>
      }
    >
      <Steps index={1} />
      {job.files.map(({ file }) => (
        <ArtworkPreview key={file.fileId} file={file} />
      ))}
      <View className="flex-row flex-wrap gap-3">
        {choiceGroups(job).map((group, index) => (
          <View key={group.key + index} className="flex-grow gap-2" style={{ flexBasis: group.options.length > 2 ? "100%" : "45%" }}>
            <Text className="text-caption font-bold uppercase tracking-widest text-text-muted">{group.label}</Text>
            {group.options.length === 1 && group.options[0].selected ? (
              <View>
                <Text className="text-body font-bold text-text-primary">{group.options[0].label}</Text>
                {group.options[0].detail && <Text className="text-caption text-text-secondary">{group.options[0].detail}</Text>}
              </View>
            ) : (
              <View className="flex-row flex-wrap gap-2">
                {group.options.map((option) => {
                  const selected = option.selected;
                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      className="min-h-12 flex-grow items-center justify-center rounded-field border border-outline p-2"
                      style={{ backgroundColor: selected ? c.textPrimary : c.surface }}
                      onPress={() => flow.change(selectOption(job, group.key, option.id))}
                    >
                      <Text className="text-body font-bold" style={{ color: selected ? c.canvas : c.textPrimary }}>
                        {option.label}
                      </Text>
                      {option.detail && (
                        <Text className="text-caption" style={{ color: selected ? c.canvas : c.textMuted }}>
                          {option.detail}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        ))}
      </View>
      {minimum > 1 && <Text className="text-body font-bold text-text-primary">Minimum {minimum} {quantityUnit(service, minimum)}</Text>}
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row items-center justify-between rounded-card border border-outline bg-surface px-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Decrease quantity"
            disabled={quantity <= minimum}
            onPress={() => set(Math.max(minimum, quantity - step))}
            className="gg-touch items-center justify-center"
          >
            <Minus size={20} color={c.textPrimary} />
          </Pressable>
          <View className="min-w-0 flex-1 flex-row items-center justify-center gap-1">
            <TextInput
              accessibilityLabel="Quantity"
              ref={input}
              selectTextOnFocus
              keyboardType="number-pad"
              maxLength={9}
              className="min-h-14 min-w-11 shrink text-body-lg font-bold text-text-primary"
              style={{ width: Math.max(44, String(quantity).length * 11), textAlign: "right" }}
              value={quantity ? String(quantity) : ""}
              onChangeText={(value) => set(Number(value.replace(/\D/g, "")))}
            />
            <Text className="text-body-lg font-bold text-text-primary">{quantityUnit(service, quantity)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Increase quantity"
            onPress={() => set(quantity + step)}
            className="gg-touch items-center justify-center"
          >
            <Plus size={20} color={c.textPrimary} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Type quantity"
          onPress={() => input.current?.focus()}
          className="h-14 w-14 items-center justify-center rounded-card border border-outline bg-surface"
        >
          <Keyboard color={c.textPrimary} />
        </Pressable>
      </View>
      {!valid && quantity < minimum && <ErrorLine text={"Enter at least " + minimum + "."} />}
      {!valid && quantity >= minimum && <ErrorLine text={"Use a whole multiple of " + step + " and a readable file."} />}
      {flow.limit && (
        <Text className="text-caption text-text-muted">
          {flow.limit.quantity.toLocaleString()} {flow.limit.unit} or more?{" "}
          <Text className="font-bold text-text-primary">GRIDGO can handle it for you.</Text>
        </Text>
      )}
    </FormScreen>
  );
}
