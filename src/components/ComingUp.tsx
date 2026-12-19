import type { Entry, UpcomingEvent } from "../lib/client";
import { formatDate, formatRupees, whenFromToday } from "../lib/format";
import { personKey, type Person } from "../lib/people";
import ReminderSignup from "./ReminderSignup";

interface Props {
  familyGroup: string;
  events: UpcomingEvent[];
  people: Person<Entry>[];
  today: string;
  onAdd: () => void;
  onOpen: (event: UpcomingEvent) => void;
}

/** Upcoming occasions, soonest first, with what to give when it's your turn. */
export default function ComingUp({ familyGroup, events, people, today, onAdd, onOpen }: Props) {
  const upcoming = events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <section className="coming" aria-labelledby="coming-title">
      <div className="coming-head">
        <h2 id="coming-title">Coming up</h2>
        <button className="link-btn" onClick={onAdd}>
          Add event
        </button>
      </div>

      {upcoming.length === 0 ? (
        <p className="coming-empty">Add the next wedding you're invited to and get an email reminder of what to give.</p>
      ) : (
        <ul className="coming-list">
          {upcoming.map((event) => {
            const person = event.personName
              ? people.find((p) => p.key === personKey(event.personName!))
              : undefined;
            const give = person?.turn.kind === "yours" ? person.turn.suggested : null;
            return (
              <li key={event.id}>
                <button className="coming-row" onClick={() => onOpen(event)}>
                  <span className="coming-body">
                    <span className="coming-title">{event.title}</span>
                    <span className="coming-meta">
                      {formatDate(event.date)}, {whenFromToday(event.date, today)}
                      {event.personName ? ` (${event.personName})` : ""}
                    </span>
                  </span>
                  {give !== null && (
                    <span className="coming-give">
                      <span className="line-turn-label">Give</span>
                      <span className="coming-amount">{formatRupees(give)}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ReminderSignup familyGroup={familyGroup} />
    </section>
  );
}
