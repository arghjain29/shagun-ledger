import type { Entry } from "../lib/client";
import { formatDate, formatRupees } from "../lib/format";
import type { Person } from "../lib/people";
import Sheet from "./Sheet";

interface Props {
  person: Person<Entry>;
  onClose: () => void;
  onEditEntry: (entry: Entry) => void;
}

function occasion(entry: Entry): string {
  const parts = [entry.eventName, formatDate(entry.eventDate)].filter(Boolean);
  return parts.length ? ` at ${parts.join(", ")}` : "";
}

export default function PersonSheet({ person, onClose, onEditEntry }: Props) {
  const { turn } = person;

  return (
    <Sheet title={person.name} onClose={onClose}>
      {person.places.length > 0 && <p className="person-places">{person.places.join(", ")}</p>}

      {turn.kind === "yours" && (
        <div className="turn turn-yours">
          <p className="turn-head">Your turn to give</p>
          <p className="turn-amount">{formatRupees(turn.suggested)}</p>
          <p className="turn-why">
            They gave {formatRupees(turn.lastReceived.amount)}
            {occasion(turn.lastReceived)}.
            {turn.suggested !== turn.lastReceived.amount &&
              " Match it, with the extra ₹1 that keeps a shagun from being a round sum."}
          </p>
        </div>
      )}

      {turn.kind === "theirs" && (
        <div className="turn turn-theirs">
          <p className="turn-head">Nothing due from you</p>
          <p className="turn-why">
            You gave {formatRupees(turn.lastGiven.amount)}
            {occasion(turn.lastGiven)}, after anything they gave.
          </p>
        </div>
      )}

      <div className="person-totals">
        <div>
          <span className="totals-label">They gave you</span>
          <span className="totals-amount ink-received">{formatRupees(person.received)}</span>
        </div>
        <div>
          <span className="totals-label">You gave them</span>
          <span className="totals-amount ink-given">{formatRupees(person.given)}</span>
        </div>
      </div>

      <h3 className="person-history-title">
        History ({person.entries.length} {person.entries.length === 1 ? "entry" : "entries"})
      </h3>
      <ol className="person-history">
        {person.entries.map((entry) => (
          <li key={entry.id}>
            <button className="history-row" onClick={() => onEditEntry(entry)}>
              <span className="history-when">{formatDate(entry.eventDate) || "No date"}</span>
              <span className="history-what">
                {entry.eventName || (entry.direction === "given" ? "You gave" : "They gave")}
              </span>
              <span className={`history-amount ${entry.direction === "given" ? "ink-given" : "ink-received"}`}>
                <span className="visually-hidden">{entry.direction === "given" ? "You gave " : "They gave "}</span>
                {entry.direction === "given" ? "−" : "+"}
                {formatRupees(entry.amount)}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="person-hint">Tap an entry to fix or delete it.</p>
    </Sheet>
  );
}
