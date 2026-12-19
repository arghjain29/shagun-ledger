import { useCallback, useEffect, useMemo, useState } from "react";
import { loadAllEntries, loadEvents, type Entry, type Family, type UpcomingEvent } from "../lib/client";
import { formatDate, formatRupees, todayIso } from "../lib/format";
import { groupByPerson } from "../lib/people";
import ComingUp from "./ComingUp";
import EntrySheet from "./EntrySheet";
import EventSheet from "./EventSheet";
import InviteSheet from "./InviteSheet";
import PersonSheet from "./PersonSheet";
import ScanFlow from "./ScanFlow";

interface Props {
  family: Family;
  userId: string;
  signOut: () => void;
}

type Sheet =
  | { kind: "none" }
  | { kind: "entry"; entry: Entry | null }
  | { kind: "invite" }
  | { kind: "event"; event: UpcomingEvent | null }
  /** Keyed by person so the sheet shows fresh data after an entry is edited. */
  | { kind: "person"; key: string };

type View = "entries" | "people";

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
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<Sheet>({ kind: "none" });
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>("entries");
  // After editing an entry opened from a person's history, go back to that person.
  const [returnToPerson, setReturnToPerson] = useState<string | null>(null);
  // Entries just added or edited glow briefly so you can see what changed.
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (fresh.size === 0) return;
    const t = window.setTimeout(() => setFresh(new Set()), 2600);
    return () => window.clearTimeout(t);
  }, [fresh]);

  function markFresh(ids: (string | undefined)[]) {
    setFresh(new Set(ids.filter((id): id is string => !!id)));
  }

  const refresh = useCallback(async () => {
    try {
      const [loadedEntries, loadedEvents] = await Promise.all([
        loadAllEntries(family.familyGroup),
        loadEvents(family.familyGroup),
      ]);
      setEntries(loadedEntries);
      setEvents(loadedEvents);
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

  // The list follows the search; the person sheet always shows a person's full history.
  const people = useMemo(() => groupByPerson(visible), [visible]);
  const allPeople = useMemo(() => groupByPerson(entries ?? []), [entries]);
  const openPerson = sheet.kind === "person" ? allPeople.find((p) => p.key === sheet.key) : undefined;
  const owedCount = people.filter((p) => p.turn.kind === "yours").length;

  function closeEntrySheet() {
    setSheet(returnToPerson ? { kind: "person", key: returnToPerson } : { kind: "none" });
    setReturnToPerson(null);
  }

  if (scanning) {
    return (
      <div className="app">
        <ScanFlow
          family={family}
          userId={userId}
          onCancel={() => setScanning(false)}
          onSaved={(count, ids) => {
            setScanning(false);
            setQuery("");
            setView("entries");
            setNotice(`Added ${count} ${count === 1 ? "entry" : "entries"} from the scan.`);
            void refresh().then(() => markFresh(ids));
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

      {entries && entries.length > 0 && (
        <ComingUp
          familyGroup={family.familyGroup}
          events={events}
          people={allPeople}
          today={todayIso()}
          onAdd={() => setSheet({ kind: "event", event: null })}
          onOpen={(event) => setSheet({ kind: "event", event })}
        />
      )}

      {entries && entries.length > 0 && (
        <div className="view-switch" role="group" aria-label="Show the register by">
          <button aria-pressed={view === "entries"} onClick={() => setView("entries")}>
            Entries
          </button>
          <button aria-pressed={view === "people"} onClick={() => setView("people")}>
            People{owedCount > 0 ? ` (${owedCount} to return)` : ""}
          </button>
        </div>
      )}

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

        {view === "people" && people.length > 0 && (
          <ol className="lines">
            {people.map((person) => (
              <li key={person.key}>
                <button className="line" onClick={() => setSheet({ kind: "person", key: person.key })}>
                  <span className="line-date">
                    {person.entries.length} {person.entries.length === 1 ? "entry" : "entries"}
                  </span>
                  <span className="line-body">
                    <span className="line-name">{person.name}</span>
                    <span className="line-meta">{person.places.join(", ")}</span>
                  </span>
                  {person.turn.kind === "yours" ? (
                    // A suggestion, not a stored amount: shown as a tag, not in register ink.
                    <span className="suggest-tag" title="Suggested amount to give them next">
                      Give {formatRupees(person.turn.suggested)}
                    </span>
                  ) : (
                    <span className="line-turn">
                      <span className="line-turn-label">Their turn</span>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}

        {view === "entries" && visible.length > 0 && (
          <ol className="lines">
            {visible.map((entry) => (
              <li key={entry.id}>
                <button
                  className={`line${fresh.has(entry.id) ? " fresh" : ""}`}
                  onClick={() => setSheet({ kind: "entry", entry })}
                >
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
          onClose={closeEntrySheet}
          onSaved={(id) => {
            closeEntrySheet();
            markFresh([id]);
            void refresh();
          }}
        />
      )}

      {openPerson && (
        <PersonSheet
          person={openPerson}
          onClose={() => setSheet({ kind: "none" })}
          onEditEntry={(entry) => {
            setReturnToPerson(openPerson.key);
            setSheet({ kind: "entry", entry });
          }}
        />
      )}

      {sheet.kind === "invite" && (
        <InviteSheet family={family} onClose={() => setSheet({ kind: "none" })} />
      )}

      {sheet.kind === "event" && (
        <EventSheet
          event={sheet.event}
          familyGroup={family.familyGroup}
          knownPeople={allPeople.map((p) => p.name)}
          onClose={() => setSheet({ kind: "none" })}
          onSaved={() => {
            setSheet({ kind: "none" });
            void refresh();
          }}
        />
      )}
    </div>
  );
}
