import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link, router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import {
  ApiError,
  type CatalogDraft,
  type CatalogReview,
  type CatalogSubmission,
  type CatalogValidation,
  type CatalogUploadIntent,
  type CatalogEditionDraft,
} from "@books/api-client";
import { sha256 } from "@books/validation";
import { api, useAuth } from "@/services/api";
import { Button, Form, styles, type Field } from "@/components/ui";
const formats = ["epub", "pdf", "paperback", "hardcover", "audiobook"] as const;
const errorText = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please try again.";
export function SellerBooks({ path }: { path: string[] }) {
  const [id, step = "review"] = path;
  const isNew = id === "new" || id === "create";
  const listing = Number(id);
  const token = useAuth((s) => s.token);
  const sellerId = useAuth((s) => s.sellerId);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  const me = useQuery({
    queryKey: ["me", token],
    queryFn: () =>
      api<{
        data: {
          email_verified: boolean;
          sellers: { status: string; membership_status: string }[];
        };
      }>("auth/me"),
    enabled: !!token,
  });
  const allowed =
    !!me.data?.data.email_verified &&
    me.data.data.sellers.some(
      (s) => s.status === "approved" && s.membership_status === "active",
    );
  const list = useQuery({
    queryKey: ["seller-books", token, sellerId, status, page],
    queryFn: () =>
      api<{ data: CatalogSubmission[]; meta: { last_page: number } }>(
        "seller/books?per_page=20&page=" +
          page +
          (status ? "&status=" + status : ""),
      ),
    enabled: allowed && !id,
  });
  const draft = useQuery({
    queryKey: ["catalog-draft", listing, token, sellerId],
    queryFn: () => api<{ data: CatalogDraft }>("seller/books/" + listing),
    enabled: allowed && Number.isInteger(listing) && listing > 0,
    refetchInterval: step === "files" ? 5000 : false,
  });
  const validation = useQuery({
    queryKey: [
      "catalog-validation",
      listing,
      token,
      sellerId,
      draft.data?.data.version,
    ],
    queryFn: () =>
      api<{ data: CatalogValidation }>(
        "seller/books/" + listing + "/validation",
      ),
    enabled: allowed && !!draft.data,
  });
  const reviews = useQuery({
    queryKey: [
      "catalog-reviews",
      listing,
      token,
      sellerId,
      draft.data?.data.version,
    ],
    queryFn: () =>
      api<{ data: CatalogReview[] }>("seller/books/" + listing + "/reviews"),
    enabled: allowed && !!draft.data,
  });
  async function refresh() {
    await client.invalidateQueries();
  }
  const data = draft.data?.data;
  const locked =
    !!data &&
    ["submitted", "in_review", "suspended", "archived"].includes(data.status);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.row}>
        <Link href="/shop">Shop as customer</Link>
        <Link href="/seller/books">Your books</Link>
        <Link href="/account/switch-role">Switch organization</Link>
      </View>
      <Text style={styles.title}>
        {isNew
          ? "Start a new book"
          : (data?.book.title ?? "Your publishing workspace")}
      </Text>
      {!token ? (
        <Link href="/login">Sign in</Link>
      ) : me.isLoading ? (
        <ActivityIndicator accessibilityLabel="Checking seller access" />
      ) : !allowed ? (
        <>
          <Text style={styles.error}>
            Verified email and an approved active seller membership are
            required. Pending, rejected and suspended sellers retain customer
            access.
          </Text>
          <Link href="/seller/application">View application status</Link>
        </>
      ) : null}
      {draft.error || list.error || me.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(draft.error ?? list.error ?? me.error)}
        </Text>
      ) : null}
      {allowed && !id ? (
        <>
          <Link href="/seller/books/new">Create new book</Link>
          <View style={styles.row}>
            {[
              "",
              "draft",
              "changes_requested",
              "submitted",
              "in_review",
              "approved",
              "rejected",
            ].map((s) => (
              <Button
                key={s}
                title={s || "All statuses"}
                onPress={() => {
                  setStatus(s);
                  setPage(1);
                }}
              />
            ))}
          </View>
          {list.isLoading ? (
            <ActivityIndicator accessibilityLabel="Loading books" />
          ) : null}
          {list.data?.data.length === 0 ? (
            <Text>No books match this filter.</Text>
          ) : null}
          {list.data?.data.map((b) => (
            <View key={b.id} style={styles.card}>
              <Text style={styles.heading}>{b.title}</Text>
              <Text>{b.status}</Text>
              <Link href={("/seller/books/" + b.id) as "/seller/books"}>
                Open book
              </Link>
            </View>
          ))}
          <View style={styles.row}>
            <Button
              title="Previous"
              disabled={page <= 1}
              onPress={() => setPage((p) => p - 1)}
            />
            <Text>Page {page}</Text>
            <Button
              title="Next"
              disabled={page >= (list.data?.meta.last_page ?? 1)}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        </>
      ) : null}
      {allowed && isNew ? (
        <Form
          endpoint="seller/books"
          fields={[
            { name: "title", label: "Title" },
            { name: "author", label: "Author" },
            { name: "synopsis", label: "Synopsis", multiline: true },
          ]}
          values={{ language: "en" }}
          title="Create draft"
          onSuccess={(value) => {
            const result = value as { data: CatalogDraft };
            router.replace(
              ("/seller/books/" + result.data.id) as "/seller/books",
            );
          }}
        />
      ) : null}
      {allowed && data ? (
        <>
          <Link
            href={("/seller/books/" + listing + "/pricing") as "/seller/books"}
          >
            Manage prices, promotions and history
          </Link>
          <Text style={styles.badge}>
            Revision {data.revision_number} - {data.status}
          </Text>
          {data.active_revision_id &&
          !["suspended", "archived"].includes(data.status) ? (
            <Text style={styles.muted}>
              The approved version stays public while this revision is edited or
              reviewed.
            </Text>
          ) : null}
          <View style={styles.row}>
            {["edit", "editions", "files", "rights", "review"].map((s) => (
              <Link
                key={s}
                href={("/seller/books/" + listing + "/" + s) as "/seller/books"}
              >
                {s}
              </Link>
            ))}
          </View>
          {locked ? (
            <Text style={styles.muted}>
              This revision is locked for editing. Review decisions and status
              remain available below.
            </Text>
          ) : (
            <>
              {step === "edit" ? (
                <MetadataEditor key={data.version} draft={data} />
              ) : null}
              {step === "editions" ? (
                <>
                  <Text style={styles.heading}>Independent editions</Text>
                  {data.editions.map((e) => (
                    <EditionEditor
                      key={e.id + ":" + data.version}
                      draft={data}
                      edition={e}
                    />
                  ))}
                  <EditionEditor key={"new:" + data.version} draft={data} />
                  <Text>POD feasibility is pending provider validation.</Text>
                </>
              ) : null}
              {step === "files" ? (
                <FileEditor draft={data} onSaved={refresh} />
              ) : null}
              {step === "rights" ? (
                <RightsEditor key={data.version} draft={data} />
              ) : null}
            </>
          )}
          {step === "review" ? (
            <>
              <Text style={styles.heading}>Submission checklist</Text>
              {validation.data?.data.valid ? (
                <Text>
                  Local checks passed. Independent review is still required.
                </Text>
              ) : (
                Object.entries(validation.data?.data.issues ?? {}).map(
                  ([key, values]) => (
                    <Text key={key} style={styles.error}>
                      {key}: {values.join(" ")}
                    </Text>
                  ),
                )
              )}
              <Text style={styles.heading}>Revision preview</Text>
              <Text>
                {data.book.title} - {data.book.language}
              </Text>
              <Text>{data.book.synopsis}</Text>
              <Text>
                {data.contributors
                  .map((c) => c.name + " (" + c.role + ")")
                  .join(", ")}
              </Text>
              <Text>
                {data.editions.map((e) => e.edition_format).join(", ")}
              </Text>
              {!locked ? (
                <Button
                  title="Submit revision for review"
                  disabled={!validation.data?.data.valid}
                  onPress={() => {
                    const submit = () => {
                      void api("seller/books/" + listing + "/submit", {
                        method: "POST",
                        body: JSON.stringify({ version: data.version }),
                      })
                        .then(refresh)
                        .catch((e) => setNotice(errorText(e)));
                    };
                    if (Platform.OS === "web") {
                      if (
                        window.confirm(
                          "Submit and lock this revision for review?",
                        )
                      )
                        submit();
                    } else
                      Alert.alert(
                        "Submit revision?",
                        "Editing locks until the reviewer records a decision.",
                        [
                          { text: "Cancel", style: "cancel" },
                          { text: "Submit", onPress: submit },
                        ],
                      );
                  }}
                />
              ) : null}
            </>
          ) : null}
          <Text style={styles.heading}>Review history</Text>
          {reviews.data?.data.length ? (
            reviews.data.data.map((r) => (
              <View key={r.id} style={styles.card}>
                <Text>
                  {r.decision} - Revision {r.revision_number}
                </Text>
                <Text>
                  {r.reason_code}: {r.notes}
                </Text>
              </View>
            ))
          ) : (
            <Text>No decisions yet.</Text>
          )}
          <Button
            title="Archive listing"
            disabled={locked}
            onPress={() => {
              const archive = () => {
                void api("seller/books/" + listing, {
                  method: "DELETE",
                  body: JSON.stringify({ version: data.version }),
                })
                  .then(refresh)
                  .catch((e) => setNotice(errorText(e)));
              };
              if (Platform.OS === "web") {
                if (
                  window.confirm(
                    "Archive this listing and remove it from discovery?",
                  )
                )
                  archive();
              } else {
                Alert.alert(
                  "Archive listing?",
                  "This removes it from discovery.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Archive", style: "destructive", onPress: archive },
                  ],
                );
              }
            }}
          />
          <Button
            title="Refresh status"
            onPress={() => {
              void refresh();
            }}
          />
        </>
      ) : null}
      {notice ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {notice}
        </Text>
      ) : null}
    </ScrollView>
  );
}
function MetadataEditor({ draft }: { draft: CatalogDraft }) {
  const [contributors, setContributors] = useState(
    draft.contributors.map((c) => ({ name: c.name, role: c.role })),
  );
  const [categories, setCategories] = useState(draft.category_ids);
  const [publisher, setPublisher] = useState(draft.book.publisher_id ?? null);
  const options = useQuery({
    queryKey: ["catalog-options"],
    queryFn: () =>
      api<{
        data: {
          categories: { id: number; name: string }[];
          publishers: { id: number; name: string }[];
        };
      }>("seller/catalog-options"),
  });
  return (
    <>
      <Text style={styles.heading}>Contributors</Text>
      {contributors.map((c, i) => (
        <View key={i} style={styles.card}>
          <TextInput
            accessibilityLabel={"Contributor " + (i + 1)}
            style={styles.input}
            value={c.name}
            onChangeText={(name) =>
              setContributors((a) =>
                a.map((v, n) => (n === i ? { ...v, name } : v)),
              )
            }
          />
          <View style={styles.row}>
            {["author", "editor", "translator", "narrator", "illustrator"].map(
              (role) => (
                <Button
                  key={role}
                  title={role + (c.role === role ? " ?" : "")}
                  onPress={() =>
                    setContributors((a) =>
                      a.map((v, n) => (n === i ? { ...v, role } : v)),
                    )
                  }
                />
              ),
            )}
          </View>
        </View>
      ))}
      <Button
        title="Add contributor"
        disabled={contributors.length >= 30}
        onPress={() =>
          setContributors((a) => [...a, { name: "", role: "author" }])
        }
      />
      <Text style={styles.heading}>Categories</Text>
      <View style={styles.row}>
        {options.data?.data.categories.map((c) => (
          <Button
            key={c.id}
            title={c.name + (categories.includes(c.id) ? " ?" : "")}
            onPress={() =>
              setCategories((a) =>
                a.includes(c.id) ? a.filter((v) => v !== c.id) : [...a, c.id],
              )
            }
          />
        ))}
      </View>
      <Text style={styles.heading}>Publisher attribution</Text>
      <Button
        title="Self-published / no publisher"
        onPress={() => setPublisher(null)}
      />
      {options.data?.data.publishers.map((p) => (
        <Button
          key={p.id}
          title={p.name + (publisher === p.id ? " ?" : "")}
          onPress={() => setPublisher(p.id)}
        />
      ))}
      <Form
        endpoint={"seller/books/" + draft.id}
        method="PATCH"
        values={{
          version: draft.version,
          contributors: contributors.filter((c) => c.name.trim()),
          category_ids: categories,
          publisher_id: publisher,
        }}
        fields={[
          { name: "title", label: "Title", value: draft.book.title },
          {
            name: "subtitle",
            label: "Subtitle",
            value: draft.book.subtitle ?? "",
          },
          {
            name: "synopsis",
            label: "Synopsis",
            value: draft.book.synopsis,
            multiline: true,
          },
          {
            name: "language",
            label: "Language code",
            value: draft.book.language,
          },
        ]}
        title="Save metadata"
      />
    </>
  );
}
function EditionEditor({
  draft,
  edition,
}: {
  draft: CatalogDraft;
  edition?: CatalogEditionDraft;
}) {
  const [format, setFormat] = useState(edition?.edition_format ?? "pdf");
  const print = ["paperback", "hardcover"].includes(format);
  const fields: Field[] = [
    {
      name: "edition_label",
      label: "Edition label",
      value: edition?.edition_label ?? "",
    },
    {
      name: "language",
      label: "Language",
      value: edition?.language ?? draft.book.language,
    },
    { name: "isbn", label: "ISBN (optional)", value: edition?.isbn ?? "" },
    {
      name: "publication_date",
      label: "Publication date YYYY-MM-DD",
      value: edition?.publication_date ?? "",
    },
  ];
  for (const key of print
    ? ["trim_width_mm", "trim_height_mm", "page_count", "binding"]
    : format === "audiobook"
      ? ["duration_seconds", "chapter_count"]
      : [])
    fields.push({
      name: "format_metadata." + key,
      label: key.replaceAll("_", " "),
      numeric: key !== "binding",
      value: String(
        edition?.specifications?.[key] ??
          (key === "binding"
            ? format === "hardcover"
              ? "casebound"
              : "perfect_bound"
            : ""),
      ),
    });
  if (edition)
    fields.push({
      name: "status",
      label: "Status (draft/disabled)",
      value: edition.status === "disabled" ? "disabled" : "draft",
    });
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>
        {edition ? "Edition " + edition.id + "  -  " + format : "Add a format"}
      </Text>
      {!edition ? (
        <View style={styles.row}>
          {formats.map((f) => (
            <Button
              key={f}
              title={f + (format === f ? " ?" : "")}
              onPress={() => setFormat(f)}
            />
          ))}
        </View>
      ) : null}
      <Form
        key={format}
        endpoint={
          edition
            ? "seller/editions/" + edition.id
            : "seller/books/" + draft.id + "/editions"
        }
        method={edition ? "PATCH" : "POST"}
        values={{ version: draft.version, format }}
        fields={fields}
        title={edition ? "Save edition" : "Add edition"}
      />
    </View>
  );
}
function RightsEditor({ draft }: { draft: CatalogDraft }) {
  const [edition, setEdition] = useState(draft.editions[0]?.id);
  const [territory, setTerritory] = useState("US");
  return (
    <>
      <Text>
        A declaration records your attestation for human review. It does not
        establish legal ownership.
      </Text>
      {draft.editions.map((e) => (
        <Button
          key={e.id}
          title={
            e.edition_format + "  -  " + e.id + (edition === e.id ? " ?" : "")
          }
          onPress={() => setEdition(e.id)}
        />
      ))}
      <View style={styles.row}>
        {["US", "CA"].map((t) => (
          <Button
            key={t}
            title={t + (territory === t ? " ?" : "")}
            onPress={() => setTerritory(t)}
          />
        ))}
      </View>
      {edition ? (
        <Form
          endpoint={"seller/books/" + draft.id + "/rights"}
          values={{
            version: draft.version,
            edition_id: edition,
            territory,
            declaration_version: "catalog-v1",
            attested: true,
          }}
          fields={[
            { name: "valid_from", label: "Effective date YYYY-MM-DD" },
            { name: "valid_until", label: "Expiry YYYY-MM-DD (optional)" },
          ]}
          title="I attest I hold distribution rights in this territory"
        />
      ) : null}
      {draft.rights.map((r, i) => (
        <Text key={i}>
          Edition {r.edition_id} - {r.territory} - {r.format_right} - {r.status}
        </Text>
      ))}
    </>
  );
}
function FileEditor({
  draft,
  onSaved,
}: {
  draft: CatalogDraft;
  onSaved: () => Promise<void>;
}) {
  const [edition, setEdition] = useState(draft.editions[0]?.id);
  const [kind, setKind] = useState("master");
  const [alt, setAlt] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload() {
    setBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if ((asset.size ?? 0) > 25 * 1024 * 1024)
        throw new Error(
          "Mobile uploads are limited to 25 MB. Use the author website for larger files.",
        );
      setProgress("Checking file integrity - ");
      const bytes = asset.file
        ? new Uint8Array(await asset.file.arrayBuffer())
        : await new File(asset.uri).bytes();
      if (bytes.length > 25 * 1024 * 1024)
        throw new Error("Use the author website for files over 25 MB.");
      const hash = sha256(bytes);
      const mime =
        asset.mimeType ??
        {
          pdf: "application/pdf",
          epub: "application/epub+zip",
          mp3: "audio/mpeg",
          m4a: "audio/mp4",
          wav: "audio/wav",
          zip: "application/zip",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          png: "image/png",
          webp: "image/webp",
        }[asset.name.split(".").pop()?.toLowerCase() ?? ""] ??
        "application/octet-stream";
      const intent = await api<{ data: CatalogUploadIntent }>(
        "seller/files/upload-intents",
        {
          method: "POST",
          body: JSON.stringify({
            version: draft.version,
            edition_id: edition,
            kind,
            filename: asset.name,
            mime,
            size_bytes: bytes.length,
            hash_sha256: hash,
            alt_text: alt,
          }),
        },
      );
      setProgress("Uploading privately. Keep the app open - ");
      const data = new FormData();
      if (asset.file) data.append("file", asset.file);
      else
        data.append("file", {
          uri: asset.uri,
          name: asset.name,
          type: mime,
        } as unknown as Blob);
      const result = await api<{ data: { id: number } }>(
        intent.data.upload_path,
        { method: "POST", body: data },
      );
      await api("seller/files/" + result.data.id + "/complete", {
        method: "POST",
      });
      setProgress("Upload complete. Validation and scanning queued.");
    } catch (e) {
      setProgress(errorText(e) + " Retry creates a new intent.");
    } finally {
      setBusy(false);
      await onSaved();
    }
  }
  return (
    <>
      <Text>
        Private uploads require scanning. Foreground only; interrupted uploads
        restart with a fresh intent. No background resume is claimed.
      </Text>
      {draft.editions.map((e) => (
        <Button
          key={e.id}
          title={
            e.edition_format + "  -  " + e.id + (edition === e.id ? " ?" : "")
          }
          disabled={busy}
          onPress={() => setEdition(e.id)}
        />
      ))}
      <View style={styles.row}>
        {["master", "cover", "print", "print_cover", "rights"].map((k) => (
          <Button
            key={k}
            title={k + (kind === k ? " ?" : "")}
            disabled={busy}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <TextInput
        accessibilityLabel="Cover alt text"
        style={styles.input}
        value={alt}
        onChangeText={setAlt}
      />
      <Button
        title={busy ? "Uploading - " : "Choose and upload private file"}
        disabled={busy || !edition}
        onPress={() => {
          void upload();
        }}
      />
      <Text accessibilityLiveRegion="polite">{progress}</Text>
      {draft.files.map((f) => (
        <Text key={f.id}>
          Edition {f.edition_id} - {f.file_role} - v{f.version} -{" "}
          {f.validation_status ?? f.scanning_status}
        </Text>
      ))}
    </>
  );
}
