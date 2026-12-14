import { MarketingHighlights } from "@/features/content/screens";
import { PublicPricing } from "@/features/catalog/pricing/display";
import { NativeCheckout } from "@/components/checkout";
import { usePreferences } from "@/services/api";
import { Download } from "@/components/download";
import { useState } from "react";
import {
  ScrollView,
  Text,
  View,
  TextInput,
  ActivityIndicator,
  Image,
} from "react-native";
import { Link, router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useAuth } from "@/services/api";
import { Button, Form, styles } from "@/components/ui";
import { records, type RecordData } from "@books/api-client";
import * as DocumentPicker from "expo-document-picker";
function Summary({ item }: { item: RecordData }) {
  return (
    <View style={{ gap: 6 }}>
      {Object.entries(item)
        .filter(
          ([k, v]) =>
            ![
              "password",
              "two_factor_secret",
              "private_storage_key",
              "snapshot",
              "metadata",
            ].includes(k) &&
            v !== null &&
            typeof v !== "object",
        )
        .slice(0, 8)
        .map(([k, v]) => (
          <Text key={k} style={k === "title" ? styles.heading : styles.muted}>
            {k.replaceAll("_", " ")}: {String(v)}
          </Text>
        ))}
    </View>
  );
}
export function Screen({
  area,
  path,
}: {
  area: "shop" | "seller" | "account";
  path: string[];
}) {
  const [
    view = area === "shop"
      ? "discover"
      : area === "seller"
        ? "dashboard"
        : "profile",
    id,
  ] = path;
  const territory = usePreferences((s) => s.territory);
  const setTerritory = usePreferences((s) => s.setTerritory);
  const [language, setLanguage] = useState("");
  const [sort, setSort] = useState("newest");
  const currency = usePreferences((s) => s.currency);
  const setCurrency = usePreferences((s) => s.setCurrency);
  const sellerId = useAuth((s) => s.sellerId);
  const token = useAuth((s) => s.token);
  const ready = useAuth((s) => s.ready);
  const [category, setCategory] = useState("");
  const [format, setFormat] = useState("");
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: () =>
      api<{ data: { slug: string; name: string }[] }>("categories"),
  });
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me", token],
    queryFn: () =>
      api<{
        data: {
          email_verified: boolean;
          sellers: {
            id: number;
            status: string;
            display_name: string;
            membership_status: string;
          }[];
        };
      }>("auth/me"),
    enabled: ready && !!token,
  });
  const sellerApproved = me.data?.data.sellers.some(
    (s) => s.status === "approved" && s.membership_status === "active",
  );
  const endpoint =
    area === "shop"
      ? ({
          discover:
            "books?territory=" +
            territory +
            "&language=" +
            language +
            "&sort=" +
            sort +
            "&currency=" +
            currency +
            "&category=" +
            category +
            (format ? "&format=" + format : ""),
          search:
            "search?territory=" +
            territory +
            "&language=" +
            language +
            "&sort=" +
            sort +
            "&currency=" +
            currency +
            "&q=" +
            encodeURIComponent(search) +
            "&category=" +
            category +
            (format ? "&format=" + format : ""),
          books:
            "books/" + id + "?currency=" + currency + "&territory=" + territory,
          categories:
            "books?category=" +
            id +
            "&currency=" +
            currency +
            "&territory=" +
            territory,
          cart: "cart?currency=" + currency,
          orders: "orders" + (id ? "/" + id : ""),
          library: "library",
          wishlist: "wishlist",
          checkout: "cart",
        }[view] ?? "books")
      : area === "seller"
        ? ({
            dashboard: "seller/dashboard",
            application: "seller/applications/me",
            verification: "seller/applications/me",
            books: "seller/books" + (id && id !== "create" ? "/" + id : ""),
            orders: "seller/orders",
            earnings: "seller/earnings",
            payouts: "seller/payouts",
            analytics: "seller/analytics",
          }[view] ?? "seller/dashboard")
        : ({
            profile: "account/profile",
            addresses: "account/addresses",
            settings: "auth/me",
            "switch-role": "auth/me",
            notifications: "notifications",
            support: "support",
          }[view] ?? "auth/me");
  const publicView =
    area === "shop" &&
    ["discover", "search", "books", "categories"].includes(view);
  const allowed =
    publicView ||
    (!!token &&
      (area !== "seller" ||
        ["application", "verification"].includes(view) ||
        sellerApproved));
  const query = useQuery({
    queryKey: ["screen", area, endpoint, token, sellerId],
    queryFn: () => api<{ data: unknown }>(endpoint),
    enabled:
      ready &&
      !!allowed &&
      !(area === "seller" && view === "books" && id === "create"),
  });
  async function action(
    url: string,
    data?: Record<string, unknown>,
    method = "POST",
  ) {
    try {
      const result = await api<{ data: unknown }>(url, {
        method,
        body: data ? JSON.stringify(data) : undefined,
      });
      setNotice("Saved successfully.");
      await client.invalidateQueries();
      return result;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Please try again.");
    }
  }
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.row}>
        <Link href="/shop">Discover</Link>
        <Link href="/shop/search">Search</Link>
        <Link href="/shop/cart">Bag</Link>
        <Link href="/shop/library">Library</Link>
        <Link href="/account/switch-role">Account</Link>
      </View>
      {area === "shop" ? (
        <View style={styles.row}>
          <Button
            title={currency === "USD" ? "USD ?" : "USD"}
            onPress={() => setCurrency("USD")}
          />
          <Button
            title={currency === "CAD" ? "CAD ?" : "CAD"}
            onPress={() => setCurrency("CAD")}
          />
        </View>
      ) : null}
      <Text style={styles.badge}>
        {area === "seller" ? "Author & publisher studio" : "Independent voices"}
      </Text>
      {area === "shop" && view === "discover" ? <MarketingHighlights /> : null}
      <Text style={styles.title}>
        {view === "discover"
          ? "Find your next chapter."
          : view.replaceAll("-", " ")}
      </Text>
      {!ready || query.isLoading ? (
        <ActivityIndicator accessibilityLabel="Loading" />
      ) : null}
      {!allowed ? (
        <View style={styles.card}>
          <Text style={styles.text}>
            {!token
              ? "Sign in to continue."
              : "An approved seller membership is required."}
          </Text>
          <Link href={!token ? "/login" : "/seller/application"}>
            {!token ? "Sign in" : "View application"}
          </Link>
        </View>
      ) : null}
      {query.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {query.error.message}
        </Text>
      ) : null}
      {area === "shop" &&
      ["discover", "search", "categories"].includes(view) ? (
        <>
          <View style={styles.row}>
            {(["US", "CA"] as const).map((t) => (
              <Button
                key={t}
                title={t + (territory === t ? " selected" : "")}
                onPress={() => setTerritory(t)}
              />
            ))}
          </View>
          <View style={styles.row}>
            {["", "en", "fr", "es", "ur", "ar", "hi"].map((l) => (
              <Button
                key={l}
                title={l || "All languages"}
                onPress={() => setLanguage(l)}
              />
            ))}
            <Button
              title={sort === "newest" ? "Newest first" : "Oldest first"}
              onPress={() =>
                setSort((s) => (s === "newest" ? "oldest" : "newest"))
              }
            />
          </View>
          <View style={styles.row}>
            <Button title="All categories" onPress={() => setCategory("")} />
            {categories.data?.data.map((c) => (
              <Button
                key={c.slug}
                title={c.name + (category === c.slug ? " ?" : "")}
                onPress={() => setCategory(c.slug)}
              />
            ))}
          </View>
          <View style={styles.row}>
            <Button title="All formats" onPress={() => setFormat("")} />
            {["epub", "pdf", "paperback", "hardcover", "audiobook"].map((f) => (
              <Button
                key={f}
                title={f + (format === f ? " ?" : "")}
                onPress={() => setFormat(f)}
              />
            ))}
          </View>
        </>
      ) : null}
      {view === "search" ? (
        <View style={styles.card}>
          <TextInput
            accessibilityLabel="Search books"
            style={styles.input}
            value={term}
            onChangeText={setTerm}
            placeholder="Title, author or ISBN"
          />
          <Button title="Search" onPress={() => setSearch(term)} />
        </View>
      ) : null}
      {area === "shop" && ["discover", "search", "categories"].includes(view)
        ? records(query.data?.data).map((book) => (
            <View style={styles.card} key={String(book.id)}>
              <Text style={styles.badge}>A new discovery</Text>
              {typeof book.cover_url === "string" ? (
                <Image
                  source={{ uri: book.cover_url }}
                  accessibilityLabel={"Cover of " + String(book.title)}
                  style={{
                    width: 180,
                    height: 270,
                    alignSelf: "center",
                    borderRadius: 6,
                  }}
                />
              ) : null}
              <Text style={styles.heading}>{String(book.title)}</Text>
              <Text style={styles.text} numberOfLines={3}>
                {String(book.synopsis)}
              </Text>
              <Link href={("/shop/books/" + book.slug) as "/shop"}>
                Explore editions →
              </Link>
            </View>
          ))
        : null}
      {area === "shop" && view === "books" && query.data ? (
        <View style={styles.card}>
          <Summary item={query.data.data as RecordData} />
          {records((query.data.data as RecordData).editions).map((edition) => (
            <View key={String(edition.sku_id)} style={styles.card}>
              <Text style={styles.heading}>
                {String(edition.edition_format).toUpperCase()}
              </Text>
              <PublicPricing
                key={String(edition.sku_id) + currency + territory}
                sku={Number(edition.sku_id)}
              />
              {edition.fulfillment_method === "pod" &&
              edition.amount !== null ? (
                <Button
                  title="Add to bag"
                  onPress={() => {
                    void action("cart/items", {
                      sku_id: edition.sku_id,
                      quantity: 1,
                      currency: edition.currency,
                    });
                  }}
                />
              ) : (
                <Text style={styles.muted}>
                  Digital purchasing is currently unavailable in the app.
                  Purchased books appear in your library.
                </Text>
              )}
            </View>
          ))}
          <Button
            title="Save to wishlist"
            onPress={() => {
              void action("wishlist/items", {
                book_id: (query.data!.data as RecordData).id,
              });
            }}
          />
        </View>
      ) : null}
      {area === "shop" && view === "cart" ? (
        <>
          {records((query.data?.data as RecordData | undefined)?.items).map(
            (item) => (
              <View style={styles.card} key={String(item.id)}>
                <Summary item={item} />
                <Button
                  title="Remove"
                  onPress={() => {
                    void action("cart/items/" + item.id, undefined, "DELETE");
                  }}
                />
              </View>
            ),
          )}
          <Link href="/shop/checkout">Review physical book checkout →</Link>
        </>
      ) : null}
      {area === "shop" && view === "checkout" ? (
        <NativeCheckout currency={currency} />
      ) : null}
      {area === "shop" && view === "library"
        ? records(query.data?.data).map((item) => (
            <View key={String(item.id)} style={styles.card}>
              <Summary item={item} />
              {item.status === "active" ? (
                <Download
                  id={Number(item.id)}
                  format={String(item.edition_format)}
                />
              ) : null}
            </View>
          ))
        : null}
      {area === "shop" && view === "orders" ? (
        <>
          {records(query.data?.data).map((order) => (
            <View style={styles.card} key={String(order.id)}>
              <Summary item={order} />
              {!id ? (
                <Link href={("/shop/orders/" + order.id) as "/shop"}>
                  View order ?
                </Link>
              ) : null}
            </View>
          ))}
          {id ? (
            <Form
              endpoint={"orders/" + id + "/refund-requests"}
              fields={[{ name: "reason", label: "Refund reason" }]}
              title="Request refund"
            />
          ) : null}
        </>
      ) : null}
      {area === "shop" && view === "wishlist" ? (
        <>
          {records(query.data?.data).map((book) => (
            <View key={String(book.id)} style={styles.card}>
              <Text style={styles.heading}>{String(book.title)}</Text>
              <Link href={("/shop/books/" + book.slug) as "/shop"}>
                Explore editions
              </Link>
              <Button
                title="Remove"
                onPress={() => {
                  void action("wishlist/items/" + book.id, undefined, "DELETE");
                }}
              />
            </View>
          ))}
        </>
      ) : null}
      {area === "seller" && allowed ? (
        <>
          <View style={styles.row}>
            {[
              "dashboard",
              "books",
              "orders",
              "pod-products",
              "earnings",
              "statements",
              "disputes",
              "payouts",
              "analytics",
              "application",
            ].map((s) => (
              <Link key={s} href={("/seller/" + s) as "/seller"}>
                {s}
              </Link>
            ))}
          </View>
          {view === "books" && !id ? (
            <>
              <Link href="/seller/books/create">Create a book +</Link>
              {records(query.data?.data).map((book) => (
                <View style={styles.card} key={String(book.id)}>
                  <Summary item={book} />
                  <Link
                    href={("/seller/books/" + book.id + "/edit") as "/seller"}
                  >
                    Edit book →
                  </Link>
                </View>
              ))}
            </>
          ) : null}
          {view === "books" && id === "create" ? (
            <Form
              endpoint="seller/books"
              fields={[
                { name: "title", label: "Title" },
                { name: "author", label: "Author" },
                { name: "synopsis", label: "Synopsis" },
              ]}
              title="Create draft"
            />
          ) : null}
          {view === "books" && id && id !== "create" ? (
            <>
              <RecordsList
                value={(query.data?.data as RecordData | undefined)?.editions}
              />
              <Form
                endpoint={"seller/books/" + id}
                method="PATCH"
                fields={[
                  { name: "title", label: "Title" },
                  { name: "synopsis", label: "Synopsis" },
                ]}
                title="Save draft"
              />
              <Form
                endpoint="seller/editions"
                values={{ listing_id: Number(id) }}
                fields={[
                  {
                    name: "edition_format",
                    label: "Format (epub/pdf/paperback/hardcover/audiobook)",
                  },
                  { name: "isbn", label: "ISBN (optional)" },
                ]}
                title="Add edition"
              />
              {records(
                (query.data?.data as RecordData | undefined)?.editions,
              ).map((sku) => (
                <View key={String(sku.id)}>
                  <Text style={styles.heading}>
                    Price · {String(sku.edition_format)}
                  </Text>
                  <Form
                    endpoint={"seller/skus/" + sku.id + "/prices"}
                    method="PATCH"
                    values={{ version: sku.price_version }}
                    fields={[
                      {
                        name: "currency",
                        label: "Currency (USD/CAD)",
                        value: "USD",
                      },
                      { name: "amount", label: "Price" },
                      { name: "reason", label: "Price change reason" },
                    ]}
                  />
                </View>
              ))}
              <Form
                endpoint="seller/uploads/intents"
                fields={[
                  {
                    name: "edition_id",
                    label: "Edition reference",
                    numeric: true,
                  },
                  {
                    name: "file_role",
                    label: "File purpose (master/rights/print)",
                    value: "master",
                  },
                ]}
                title="Choose and upload file"
                onSuccess={(v) => {
                  const intent = (v as { data: { id: string } }).data;
                  void DocumentPicker.getDocumentAsync({
                    copyToCacheDirectory: true,
                  }).then(async (file) => {
                    if (file.canceled) return;
                    const asset = file.assets[0];
                    const data = new FormData();
                    data.append("file", {
                      uri: asset.uri,
                      name: asset.name,
                      type: asset.mimeType ?? "application/octet-stream",
                    } as unknown as Blob);
                    try {
                      const result = await api<{
                        data: { id: number; scanning_status: string };
                      }>("seller/uploads/" + intent.id, {
                        method: "POST",
                        body: data,
                      });
                      setNotice(
                        "File " +
                          result.data.id +
                          " · " +
                          result.data.scanning_status,
                      );
                    } catch (e) {
                      setNotice(
                        e instanceof Error ? e.message : "Upload failed.",
                      );
                    }
                  });
                }}
              />
              <Form
                endpoint={"seller/books/" + id + "/rights"}
                fields={[
                  {
                    name: "edition_id",
                    label: "Edition reference",
                    numeric: true,
                  },
                  {
                    name: "territory",
                    label: "Territory (US/CA)",
                    value: "US",
                  },
                  { name: "valid_from", label: "Rights start (YYYY-MM-DD)" },
                  {
                    name: "evidence_file_id",
                    label: "Rights evidence file reference",
                    numeric: true,
                  },
                ]}
                title="Save rights"
              />
              <Button
                title="Submit for review"
                onPress={() => {
                  void action("seller/books/" + id + "/submit");
                }}
              />
            </>
          ) : null}
          {["application", "verification"].includes(view) ? (
            <>
              <RecordsList value={query.data?.data} />
              {!me.data?.data.email_verified ? (
                <>
                  <Text style={styles.error}>
                    Verify your email before applying. Check your inbox or
                    resend the email from account settings.
                  </Text>
                  <Link href="/account/settings">Account settings</Link>
                </>
              ) : null}
              {me.data?.data.email_verified &&
              records(query.data?.data).length === 0 ? (
                <Form
                  endpoint="seller/applications"
                  values={{ agreement_version: "development-v1" }}
                  fields={[
                    { name: "proposed_name", label: "Public name" },
                    {
                      name: "entity_type",
                      label: "Seller type (author/publisher)",
                      value: "author",
                    },
                    { name: "country", label: "Country (US/CA)", value: "US" },
                  ]}
                  title="Submit application"
                />
              ) : null}
            </>
          ) : null}
          {!["books", "application", "verification"].includes(view) ? (
            <RecordsList value={query.data?.data} />
          ) : null}
        </>
      ) : null}
      {area === "account" && allowed ? (
        <>
          <View style={styles.row}>
            {[
              "profile",
              "addresses",
              "settings",
              "switch-role",
              "notifications",
              "support",
            ].map((s) => (
              <Link key={s} href={("/account/" + s) as "/account"}>
                {s}
              </Link>
            ))}
          </View>
          {view === "switch-role" ? (
            <>
              {me.data?.data.sellers.map((seller) => (
                <View key={seller.id}>
                  <Text>
                    {seller.display_name}: {seller.status} /{" "}
                    {seller.membership_status}
                  </Text>
                  {seller.status === "approved" &&
                  seller.membership_status === "active" ? (
                    <Button
                      title={"Open " + seller.display_name}
                      onPress={() => {
                        void useAuth
                          .getState()
                          .selectSeller(seller.id)
                          .then(() => router.push("/seller/dashboard"))
                          .catch((e: Error) => setNotice(e.message));
                      }}
                    />
                  ) : null}
                </View>
              ))}
              <Link href="/shop">Shop as a customer →</Link>
              {sellerApproved ? (
                <Link href="/seller/dashboard">Open seller studio →</Link>
              ) : (
                <Link href="/seller/application">Become a seller →</Link>
              )}
            </>
          ) : null}
          {view === "profile" ? (
            <Form
              endpoint="account/profile"
              method="PATCH"
              fields={[{ name: "name", label: "Full name" }]}
            />
          ) : null}
          {view === "addresses" ? (
            <>
              <RecordsList value={query.data?.data} />
              <Form
                endpoint="account/addresses"
                fields={[
                  "recipient",
                  "line1",
                  "city",
                  "region",
                  "postal_code",
                  "country",
                ].map((name) => ({ name, label: name.replaceAll("_", " ") }))}
              />
            </>
          ) : null}
          {view === "support" ? (
            <>
              <RecordsList value={query.data?.data} />
              <Form
                endpoint="support"
                fields={[
                  { name: "subject", label: "Subject" },
                  { name: "body", label: "How can we help?" },
                ]}
                title="Send request"
              />
            </>
          ) : null}
          {view === "notifications"
            ? records(query.data?.data).map((item) => {
                const data = (
                  typeof item.data === "string"
                    ? JSON.parse(item.data)
                    : item.data
                ) as { title?: string; message?: string };
                return (
                  <View style={styles.card} key={String(item.id)}>
                    <Text style={styles.heading}>
                      {data?.title ?? "Account update"}
                    </Text>
                    <Text style={styles.text}>{data?.message}</Text>
                    {!item.read_at ? (
                      <Button
                        title="Mark as read"
                        onPress={() => {
                          void action("notifications/" + item.id + "/read");
                        }}
                      />
                    ) : null}
                  </View>
                );
              })
            : null}
          {view === "settings" ? (
            <>
              <Button
                title="Resend verification email"
                onPress={() => {
                  void action("auth/resend-verification");
                }}
              />
              <Button
                title="Sign out"
                onPress={() => {
                  void action("auth/logout")
                    .then(() => useAuth.getState().setToken(null))
                    .then(() => {
                      client.clear();
                      router.replace("/shop");
                    });
                }}
              />
            </>
          ) : null}
        </>
      ) : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {notice}
        </Text>
      ) : null}
      {query.isSuccess && records(query.data?.data).length === 0 ? (
        <Text style={styles.muted}>
          Nothing here yet. New activity will appear here.
        </Text>
      ) : null}
    </ScrollView>
  );
}
function RecordsList({ value }: { value: unknown }) {
  return (
    <>
      {records(value).map((item, i) => (
        <View key={String(item.id ?? i)} style={styles.card}>
          <Summary item={item} />
        </View>
      ))}
    </>
  );
}
