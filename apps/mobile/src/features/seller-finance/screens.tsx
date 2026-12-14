import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { financeClient, displayMoney, minorDecimal } from "@books/api-client";
import { api, useAuth } from "@/services/api";
import { Button, styles } from "@/components/ui";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
const client = financeClient(api);
const today = () => new Date().toISOString().slice(0, 10);
export function SellerFinanceScreen({
  view,
  id,
}: {
  view: string;
  id?: number;
}) {
  const { token, sellerId } = useAuth();
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD"),
    [from, setFrom] = useState(() => today().slice(0, 7) + "-01"),
    [to, setTo] = useState(today),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const query = new URLSearchParams({
    currency,
    from,
    to,
    page: String(page),
  }).toString();
  const data = useQuery({
    queryKey: ["seller-finance", token, sellerId, view, id, query],
    enabled: !!token,
    queryFn: async () => {
      if (view === "earnings") {
        const [summary, transactions] = await Promise.all([
          client.earnings(query),
          client.transactions(query),
        ]);
        return {
          kind: "earnings" as const,
          summary: summary.data,
          transactions: transactions.data,
        };
      }
      if (view === "payouts") {
        if (id)
          return {
            kind: "detail" as const,
            detail: (await client.payout(id)).data,
          };
        const [payouts, account, eligibility] = await Promise.all([
          client.payouts(query),
          client.account(currency),
          client.eligibility(currency),
        ]);
        return {
          kind: "payouts" as const,
          payouts: payouts.data,
          account: account.data,
          eligibility: eligibility.data,
        };
      }
      if (view === "statements")
        return {
          kind: "statements" as const,
          statements: (await client.statements(query)).data,
        };
      return {
        kind: "disputes" as const,
        disputes: (await client.sellerDisputes(query)).data,
      };
    },
  });
  const refresh = useCallback(
    () => (token ? data.refetch() : Promise.resolve()),
    [token, data.refetch],
  );
  usePricingRefresh(refresh);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      if (
        useAuth.getState().token !== token ||
        useAuth.getState().sellerId !== sellerId
      )
        return;
      await refresh();
      setNotice("Request completed in the sandbox.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Finance request failed.");
    } finally {
      setBusy(false);
    }
  }
  async function download(statement: number) {
    const session = useAuth.getState();
    if (!session.token) throw new Error("Sign in again.");
    const url =
      (
        process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:8000/api/v1"
      ).replace(/\/$/, "") +
      "/" +
      client.statementPath(statement);
    const headers: Record<string, string> = {
      Authorization: "Bearer " + session.token,
      ...(session.sellerId ? { "X-Seller-ID": String(session.sellerId) } : {}),
    };
    const unchanged = () => {
      if (
        useAuth.getState().token !== session.token ||
        useAuth.getState().sellerId !== session.sellerId
      )
        throw new Error("Seller context changed. Retry the download.");
    };
    let file: File | undefined;
    try {
      if (Platform.OS === "web") {
        const r = await fetch(url, { headers });
        if (!r.ok)
          throw new Error("Statement access denied. Refresh and retry.");
        const blob = await r.blob();
        unchanged();
        const local = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = local;
        a.download = "seller-statement-" + statement + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(local), 1000);
      } else {
        if (!(await Sharing.isAvailableAsync()))
          throw new Error("Sharing unavailable on this device.");
        file = new File(
          Paths.cache,
          "statement-" + statement + "-" + Date.now() + ".csv",
        );
        await File.downloadFileAsync(url, file, { headers });
        unchanged();
        await Sharing.shareAsync(file.uri, {
          mimeType: "text/csv",
          dialogTitle: "Save seller statement",
        });
      }
    } finally {
      if (file?.exists) file.delete();
    }
  }
  if (!token)
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Seller finance</Text>
        <Link href="/login">Sign in to view your earnings</Link>
      </View>
    );
  const value = data.data;
  const row =
    value?.kind === "earnings"
      ? value.summary.currencies.find((c) => c.currency === currency)
      : null;
  const last =
    value?.kind === "earnings"
      ? value.transactions.last_page
      : value?.kind === "payouts"
        ? value.payouts.last_page
        : value?.kind === "statements"
          ? value.statements.last_page
          : value?.kind === "disputes"
            ? value.disputes.last_page
            : 1;
  const money = (a: string, c: "USD" | "CAD" = currency) => displayMoney(a, c);
  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={
        <RefreshControl refreshing={data.isRefetching} onRefresh={refresh} />
      }
    >
      <Text style={styles.title}>
        {view === "earnings"
          ? "Seller earnings"
          : view === "payouts"
            ? "Payout history"
            : view === "statements"
              ? "Seller statements"
              : "Sales disputes"}
      </Text>
      <Text style={styles.muted}>
        Sandbox finance. Live payouts are blocked pending provider and legal
        approval. Transfers do not confirm bank deposits.
      </Text>
      {["earnings", "payouts", "statements", "disputes"].map((v) => (
        <Link key={v} href={("/seller/" + v) as "/seller/earnings"}>
          {v}
        </Link>
      ))}
      <View style={{ flexDirection: "row", gap: 12 }}>
        {(["USD", "CAD"] as const).map((c) => (
          <Button
            key={c}
            title={(currency === c ? "Selected " : "") + c}
            onPress={() => {
              setCurrency(c);
              setPage(1);
            }}
          />
        ))}
      </View>
      <TextInput
        accessibilityLabel="Finance period start YYYY-MM-DD"
        value={from}
        onChangeText={setFrom}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="Finance period end YYYY-MM-DD"
        value={to}
        onChangeText={setTo}
        style={styles.input}
      />
      {data.isPending ? <ActivityIndicator /> : null}
      {data.error ? (
        <Text accessibilityRole="alert">{data.error.message}</Text>
      ) : null}
      {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
      {value?.kind === "earnings" && row ? (
        <>
          <View style={styles.card}>
            <Text style={styles.heading}>Earnings breakdown</Text>
            {[
              ["Captured gross", row.gross],
              ["Commission", row.commission],
              ["Seller costs", row.seller_costs],
              ["Refund deductions", row.seller_refunds],
              ["Pending", row.balances.pending_amount],
              ["Held / reserve", row.balances.held_amount],
              ["Available", row.balances.available_amount],
              ["In transit", row.balances.in_transit_amount],
              ["Debt", row.balances.debt_amount],
            ].map(([label, amount]) => (
              <Text key={label}>
                {label}: {money(amount)}
              </Text>
            ))}
            <Text>
              Sales use the selected period; balances show the current journal
              position.
            </Text>
          </View>
          <Text style={styles.heading}>Sales by book and format</Text>
          {row.books.map((b, index) => (
            <View key={index} style={styles.card}>
              <Text>
                {b.title} / {b.format}: {money(minorDecimal(b.gross_minor))}
              </Text>
              <View
                accessibilityLabel={b.title + " sales"}
                style={{
                  height: 12,
                  backgroundColor: "#176b5b",
                  width: `${Math.max(1, (b.gross_minor / Math.max(1, ...row.books.map((x) => x.gross_minor))) * 100)}%`,
                }}
              />
            </View>
          ))}
          {row.balances.holds.map((h) => (
            <Text key={h.id}>
              Hold: {h.reason.replaceAll("_", " ")} / {money(h.amount)} / review{" "}
              {h.release_at ?? "required"}
            </Text>
          ))}
          {value.transactions.data.map((t) => (
            <View style={styles.card} key={t.id}>
              <Text style={styles.heading}>
                {t.title} / {t.format}
              </Text>
              <Text>
                Order {t.order_number}; gross {money(t.gross, t.currency)},
                commission {money(t.commission_amount, t.currency)}, proceeds
                before costs {money(t.seller_proceeds, t.currency)}.
              </Text>
              <Text>
                Commission version {t.rule_version_id}; policy{" "}
                {t.policy_version_id}.
              </Text>
            </View>
          ))}
          {!value.transactions.data.length ? (
            <Text>No recognized sales in this period.</Text>
          ) : null}
        </>
      ) : null}
      {value?.kind === "payouts" ? (
        <>
          <View style={styles.card}>
            <Text style={styles.heading}>Connected account</Text>
            <Text>
              {value.account.verification_status} /{" "}
              {value.account.capability_status}
            </Text>
            <Button
              title="Start mock onboarding"
              disabled={busy}
              onPress={() => void act(() => client.onboard(currency))}
            />
            <Text>Mock onboarding collects no bank or KYC information.</Text>
            <Text style={styles.heading}>Payout eligibility</Text>
            <Text>
              {value.eligibility.eligible
                ? "Eligible for a reviewed mock batch"
                : "Payout blocked"}
            </Text>
            {value.eligibility.reasons.map((r) => (
              <Text key={r}>{r.replaceAll("_", " ")}</Text>
            ))}
          </View>
          {value.payouts.data.length ? (
            value.payouts.data.map((p) => (
              <View style={styles.card} key={p.id}>
                <Link href={("/seller/payouts/" + p.id) as "/seller/payouts"}>
                  Payout {p.id}: {money(String(p.amount), p.currency)}
                </Link>
                <Text>
                  {p.status} / transfer {p.transfer_state ?? "pending"} / bank{" "}
                  {p.payout_state ?? "pending"}
                </Text>
                {p.failure_code ? (
                  <Text>{p.failure_code.replaceAll("_", " ")}</Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text>No payouts in this currency.</Text>
          )}
        </>
      ) : null}
      {value?.kind === "detail" ? (
        <View style={styles.card}>
          <Text style={styles.heading}>Payout {value.detail.id}</Text>
          <Text>
            {money(value.detail.amount, value.detail.currency)} /{" "}
            {value.detail.status}
          </Text>
          <Text>
            Transfer: {value.detail.transfer_state ?? "not requested"}; bank
            payout: {value.detail.payout_state ?? "not requested"}.
          </Text>
          <Text>{value.detail.notice}</Text>
          {value.detail.events.map((e, i) => (
            <Text key={i}>
              {e.type} / {e.recorded_at}
            </Text>
          ))}
        </View>
      ) : null}
      {value?.kind === "statements" ? (
        <>
          <Button
            title="Generate private statement for period"
            disabled={busy}
            onPress={() => void act(() => client.statement(currency, from, to))}
          />
          {value.statements.data.length ? (
            value.statements.data.map((s) => (
              <View key={s.id} style={styles.card}>
                <Text style={styles.heading}>
                  {s.currency} / {s.period_start} to {s.period_end}
                </Text>
                <Text>Ledger checkpoint {s.ledger_checkpoint}</Text>
                <Button
                  title={"Save statement " + s.id}
                  disabled={busy}
                  onPress={() => void act(() => download(s.id))}
                />
              </View>
            ))
          ) : (
            <Text>No statements yet.</Text>
          )}
        </>
      ) : null}
      {value?.kind === "disputes" ? (
        value.disputes.data.length ? (
          value.disputes.data.map((d) => (
            <View key={d.id} style={styles.card}>
              <Text style={styles.heading}>
                Dispute {d.id} / {d.stage}
              </Text>
              <Text>
                {d.reason} / outcome {d.final_outcome ?? "under review"} /
                deadline {d.deadline ?? "not supplied"}
              </Text>
              {d.allocations.map((a) => (
                <Text key={a.order_item_id}>
                  Item {a.order_item_id}: held{" "}
                  {money(String(a.held_amount), d.currency)}; loss{" "}
                  {money(String(a.lost_amount), d.currency)}
                </Text>
              ))}
            </View>
          ))
        ) : (
          <Text>No disputes affecting your sales.</Text>
        )
      ) : null}
      {!id ? (
        <View style={{ gap: 8 }}>
          <Button
            title="Previous page"
            disabled={page <= 1}
            onPress={() => setPage((p) => p - 1)}
          />
          <Text>
            Page {page} of {last}
          </Text>
          <Button
            title="Next page"
            disabled={page >= last}
            onPress={() => setPage((p) => p + 1)}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
