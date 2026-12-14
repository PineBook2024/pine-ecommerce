import { useState, type ReactNode } from "react";
import { Text, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { fulfillmentClient } from "@books/api-client";
import { api, useAuth } from "@/services/api";
import { Button, styles } from "./ui";
const client = fulfillmentClient(api);
export function Download({
  id,
  renderButton,
}: {
  id: number;
  format?: string;
  renderButton?: (props: { busy: boolean; onPress: () => void }) => ReactNode;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function download() {
    setBusy(true);
    setMessage("");
    let file: File | undefined;
    try {
      const token = useAuth.getState().token;
      if (!token) throw new Error("Sign in to download.");
      const { data } = await client.download(id);
      const base = new URL(
        process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:8000/api/v1",
      );
      const url = new URL(data.url);
      if (
        url.origin !== base.origin ||
        !url.pathname.startsWith(
          base.pathname.replace(/\/$/, "") + "/downloads/",
        )
      )
        throw new Error("Download service address mismatch.");
      if (Platform.OS === "web") {
        const response = await fetch(url.toString(), {
          headers: { Authorization: "Bearer " + token },
        });
        if (!response.ok)
          throw new Error(
            "Download expired or access changed. Refresh access and retry.",
          );
        const blob = await response.blob();
        if (useAuth.getState().token !== token)
          throw new Error("Account changed. Sign in again.");
        const local = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = local;
        a.download = data.filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(local), 1000);
      } else {
        if (!(await Sharing.isAvailableAsync()))
          throw new Error("Save/share is unavailable on this device.");
        file = new File(
          Paths.cache,
          "purchase-" + id + "-" + Date.now() + "-" + data.filename,
        );
        await File.downloadFileAsync(data.url, file, {
          headers: { Authorization: "Bearer " + token },
        });
        if (useAuth.getState().token !== token)
          throw new Error("Account changed. Sign in again.");
        await Sharing.shareAsync(file.uri, {
          mimeType: data.mime,
          dialogTitle: "Save your purchased edition",
        });
      }
      setMessage(
        "Download prepared. Save or share it using your device controls.",
      );
    } catch (e) {
      setMessage(
        (e instanceof Error ? e.message : "Download failed.") +
          " You can request a fresh link and retry.",
      );
    } finally {
      if (file?.exists) file.delete();
      setBusy(false);
    }
  }
  return (
    <>
      {renderButton ? (
        renderButton({ busy, onPress: () => void download() })
      ) : (
        <Button
          title={busy ? "Preparing your edition " : "Download edition"}
          disabled={busy}
          onPress={() => void download()}
        />
      )}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {message}
        </Text>
      ) : null}
    </>
  );
}
