import { useCallback, useEffect, useMemo, useState } from "react";
import { loadAllEntries, type Entry, type Family } from "../lib/client";
import { formatDate, formatRupees } from "../lib/format";
import EntrySheet from "./EntrySheet";
import InviteSheet from "./InviteSheet";
import ScanFlow from "./ScanFlow";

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
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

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

  if (scanning) {
    return (
      <div className="app">
        <ScanFlow
          family={family}
          userId={userId}
          onCancel={() => setScanning(false)}
          onSaved={(count) => {
            setScanning(false);
            setQuery("");
            setNotice(`Added ${count} ${count === 1 ? "entry" : "entries"} from the scan.`);
            void refresh();
          }}
        />
      </div>
    );
  }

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
            <p>Photograph a page of your old shagun notebook, or add the first entry you remember.</p>
            <div className="empty-actions">
              <button className="btn btn-primary" onClick={() => setScanning(true)}>
                Scan a notebook page
              </button>
              <button className="btn" onClick={() => setSheet({ kind: "entry", entry: null })}>
                Add an entry by hand
              </button>
            </div>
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
        <div className="fab-group">
          <button className="fab fab-secondary" onClick={() => setSheet({ kind: "entry", entry: null })}>
            Add entry
          </button>
          <button className="fab" onClick={() => setScanning(true)}>
            Scan page
          </button>
        </div>
      )}

      {notice && (
        <p className="toast" role="status">
          {notice}
        </p>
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
