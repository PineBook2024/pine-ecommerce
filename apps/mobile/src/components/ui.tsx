import { useState } from "react";
import { Text, TextInput, View, Pressable, StyleSheet } from "react-native";
import { ApiError } from "@books/api-client";
import { api } from "@/services/api";
import { useQueryClient } from "@tanstack/react-query";
export const styles = StyleSheet.create({
  page: { padding: 22, gap: 18, paddingBottom: 60 },
  title: { fontSize: 34, fontFamily: "serif", color: "#182239" },
  heading: { fontSize: 22, fontFamily: "serif", color: "#182239" },
  text: { fontSize: 16, lineHeight: 24, color: "#424b5b" },
  muted: { fontSize: 13, lineHeight: 21, color: "#657080" },
  card: {
    backgroundColor: "#fff",
    borderColor: "#e4e1da",
    borderWidth: 1,
    borderRadius: 14,
    padding: 20,
    gap: 12,
  },
  button: {
    padding: 14,
    borderRadius: 8,
    backgroundColor: "#182239",
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderColor: "#c9cbd1",
    padding: 13,
    borderRadius: 8,
    backgroundColor: "white",
    color: "#182239",
  },
  error: { color: "#9e2828", lineHeight: 22 },
  row: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  badge: {
    color: "#a46936",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
});
export function Button({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled ? { opacity: 0.5 } : null]}
    >
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}
export type Field = {
  name: string;
  label: string;
  value?: string;
  secret?: boolean;
  numeric?: boolean;
  multiline?: boolean;
};
export function Form({
  endpoint,
  fields,
  values = {},
  method = "POST",
  title = "Save",
  onSuccess,
}: {
  endpoint: string;
  fields: Field[];
  values?: Record<string, unknown>;
  method?: string;
  title?: string;
  onSuccess?: (value: unknown) => void | Promise<void>;
}) {
  const [data, setData] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const client = useQueryClient();
  return (
    <View style={styles.card}>
      {fields.map((f) => (
        <View key={f.name} style={{ gap: 6 }}>
          <Text style={styles.text}>{f.label}</Text>
          <TextInput
            accessibilityLabel={f.label}
            style={styles.input}
            multiline={f.multiline}
            secureTextEntry={f.secret}
            keyboardType={f.numeric ? "numeric" : "default"}
            autoCapitalize="none"
            value={data[f.name] ?? f.value ?? ""}
            onChangeText={(value) =>
              setData((old) => ({ ...old, [f.name]: value }))
            }
          />
        </View>
      ))}
      <Button
        title={busy ? "Working…" : title}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setMessage("");
          const body: Record<string, unknown> = { ...values };
          for (const f of fields) {
            const value = data[f.name] ?? f.value;
            if (value) {
              const converted = f.numeric ? Number(value) : value;
              if (f.name.includes(".")) {
                const [group, key] = f.name.split(".");
                const nested = (body[group] ?? {}) as Record<string, unknown>;
                nested[key] = converted;
                body[group] = nested;
              } else body[f.name] = converted;
            }
          }
          void api(endpoint, { method, body: JSON.stringify(body) })
            .then(async (value) => {
              setMessage("Saved successfully.");
              void client.invalidateQueries();
              await onSuccess?.(value);
            })
            .catch((e) =>
              setMessage(
                e instanceof ApiError
                  ? [e.message, ...Object.values(e.fields).flat()].join(" ")
                  : e instanceof Error
                    ? e.message
                    : "Please try again.",
              ),
            )
            .finally(() => setBusy(false));
        }}
      />
      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}
