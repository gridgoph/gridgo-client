import { useRef } from "react";
import { type TextInput, View } from "react-native";

import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";
import type { useDropoffEditor } from "@/hooks/useDropoffEditor";
import { ADDRESS_LABEL_MAX, DELIVERY_CITY } from "@/lib/address";

type Editor = ReturnType<typeof useDropoffEditor>;

/** Put the required street first, then the optional rider and saved-place details. */
export function DropoffDetails({
  editor,
  labelLocked = false,
  namePlaceholder = "Home",
}: {
  editor: Editor;
  /** Home / Work from Saved Places — the name is the destination, not a field. */
  labelLocked?: boolean;
  namePlaceholder?: string;
}) {
  const name = useRef<TextInput>(null);
  const landmark = useRef<TextInput>(null);
  const streetError = editor.touched && editor.addressCheck.field === "line1" ? editor.addressCheck.reason : null;
  return (
    <View className="gap-4">
      <View className="gap-2">
        <FormField
          label="Street and building"
          error={streetError}
        >
          <TextField
            invalid={!!streetError}
            returnKeyType="next"
            onSubmitEditing={() => landmark.current?.focus()}
            value={editor.line1}
            onChangeText={editor.setLine1}
            placeholder="12 Quimpo Blvd, Unit 3"
            accessibilityLabel="Street and building"
            autoCapitalize="words"
          />
        </FormField>
        <WhyWeAsk>{`We add ${DELIVERY_CITY}. Your rider uses this address for delivery.`}</WhyWeAsk>
      </View>

      <FormField label="Landmark" optional>
        <TextField
          inputRef={landmark}
          returnKeyType={labelLocked ? "done" : "next"}
          onSubmitEditing={labelLocked ? undefined : () => name.current?.focus()}
          value={editor.landmark}
          onChangeText={editor.setLandmark}
          placeholder="Beside the blue gate"
          accessibilityLabel="Landmark"
          autoCapitalize="sentences"
        />
      </FormField>

      {labelLocked ? null : (
        <FormField
          label="Name this place"
          optional
        >
          <TextField
            inputRef={name}
            returnKeyType="done"
            value={editor.label}
            onChangeText={editor.setLabel}
            placeholder={namePlaceholder}
            accessibilityLabel="Name this place"
            maxLength={ADDRESS_LABEL_MAX}
            autoCapitalize="words"
          />
        </FormField>
      )}
    </View>
  );
}
