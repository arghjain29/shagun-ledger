import { useCallback, useEffect, useMemo, useState } from "react";
import { loadAllEntries, type Entry, type Family } from "../lib/client";
import { formatDate, formatRupees } from "../lib/format";
import EntrySheet from "./EntrySheet";
import InviteSheet from "./InviteSheet";

interface Props {
  family: Family;
  userId: string;
  signOut: () => void;
}

type Sheet = { kind: "none" } | { kind: "entry"; entry: Entry | null } | { kind: "invite" };

function matches(entry: Entry, query: string): boolean {
  if (!query) return true;
  const haystack = [entry.personName, entry.place, entry.eventName, entry.note]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

function byNewest(a: Entry, b: Entry): number {
  const ad = a.eventDate ?? a.createdAt ?? "";
  const bd = b.eventDate ?? b.createdAt ?? "";
  return bd.localeCompare(ad);
}

export default function Ledger({ family, userId, signOut }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<Sheet>({ kind: "none" });

  const refresh = useCallback(async () => {
    try {
      setEntries(await loadAllEntries(family.familyGroup));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [family.familyGroup]);

  useEffect(() => {
    void refresh();
    // Pick up entries other family members added while this tab was in the background.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const visible = useMemo(
    () => (entries ?? []).filter((e) => matches(e, query.trim())).sort(byNewest),
    [entries, query],
  );

  const totals = useMemo(() => {
    let received = 0;
    let given = 0;
    for (const e of visible) {
      if (e.direction === "given") given += e.amount;
      else received += e.amount;
    }
    return { received, given };
  }, [visible]);

  return (
    <div className="app">
      <header className="cover">
        <div className="cover-row">
          <h1 className="cover-title">{family.name}</h1>
          <button className="cover-btn" onClick={() => setSheet({ kind: "invite" })}>
            Invite family
          </button>
        </div>
        <label className="search">
          <span className="visually-hidden">Search the register</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a name, village or wedding"
          />
        </label>
      </header>

      <section className="totals" aria-label="Totals for the entries shown">
        <div>
          <span className="totals-label">Received</span>
          <span className="totals-amount ink-received">{formatRupees(totals.received)}</span>
        </div>
        <div>
          <span className="totals-label">Gave</span>
          <span className="totals-amount ink-given">{formatRupees(totals.given)}</span>
        </div>
      </section>

      <main className="register">
        {error && (
          <p className="error" role="alert">
            Couldn't load entries: {error}{" "}
            <button className="link-btn" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        )}

        {entries === null && !error && <p className="status-line">Opening your register…</p>}

        {entries?.length === 0 && (
          <div className="empty">
            <p className="hand">The register is empty.</p>
            <p>Add the first shagun you remember, or wait for the scan feature to read your old notebook.</p>
            <button className="btn btn-primary" onClick={() => setSheet({ kind: "entry", entry: null })}>
              Add first entry
            </button>
          </div>
        )}

        {entries && entries.length > 0 && visible.length === 0 && (
          <p className="status-line">Nothing matches "{query}". Try a shorter name or the village.</p>
        )}

        {visible.length > 0 && (
          <ol className="lines">
            {visible.map((entry) => (
              <li key={entry.id}>
                <button className="line" onClick={() => setSheet({ kind: "entry", entry })}>
                  <span className="line-date">{formatDate(entry.eventDate)}</span>
                  <span className="line-body">
                    <span className="line-name">{entry.personName}</span>
                    <span className="line-meta">
                      {[entry.place, entry.eventName].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span
                    className={`line-amount ${entry.direction === "given" ? "ink-given" : "ink-received"}`}
                  >
                    <span className="visually-hidden">
                      {entry.direction === "given" ? "Gave " : "Received "}
                    </span>
                    {entry.direction === "given" ? "−" : "+"}
                    {formatRupees(entry.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </main>

      <footer className="foot">
        <button className="link-btn" onClick={signOut}>
          Sign out
        </button>
      </footer>

      {entries && entries.length > 0 && (
        <button className="fab" onClick={() => setSheet({ kind: "entry", entry: null })}>
          Add entry
        </button>
      )}

      {sheet.kind === "entry" && (
        <EntrySheet
          entry={sheet.entry}
          familyGroup={family.familyGroup}
          userId={userId}
          onClose={() => setSheet({ kind: "none" })}
          onSaved={() => {
            setSheet({ kind: "none" });
            void refresh();
          }}
        />
      )}

      {sheet.kind === "invite" && (
        <InviteSheet family={family} onClose={() => setSheet({ kind: "none" })} />
      )}
    </div>
  );
}
