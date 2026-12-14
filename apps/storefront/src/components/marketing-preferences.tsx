"use client";
import { AnimateButton, AnimateCheckbox } from "@/components/ui/animated";
import { useEffect, useState } from "react";
import { operationsClient, request } from "@books/api-client";
const client = operationsClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
export function MarketingPreferences() {
  const [value, setValue] = useState(false),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    let current = true;
    void client
      .preferences()
      .then((r) => {
        if (current) {
          setValue(r.data.opted_in);
          setReady(true);
        }
      })
      .catch((e) => {
        if (current) setMessage(e.message);
      });
    return () => {
      current = false;
    };
  }, []);
  async function save() {
    setBusy(true);
    try {
      await client.preference(value);
      setMessage("Your email preference has been saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Preference unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>What would you like to receive?</h2>
      <p>
        Offers are optional and off by default. Security, service and order
        notices are unaffected.
      </p>
      <label>
        <AnimateCheckbox
          checked={value}
          onCheckedChange={(checked) => setValue(checked === true)}
          disabled={!ready || busy}
        />{" "}
        Optional marketing offers
      </label>
      <AnimateButton onClick={() => void save()} disabled={!ready || busy}>
        Save marketing preference
      </AnimateButton>
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}
