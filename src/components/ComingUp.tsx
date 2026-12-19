import type { Entry, UpcomingEvent } from "../lib/client";
import { formatRupees, whenFromToday } from "../lib/format";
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

const monthName = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });

/**
 * Upcoming occasions, pencilled onto the register page: what has happened is in
 * pen (the entries below), what is planned is in pencil. The day sits in the margin
 * like a calendar date, and what to give is on the right.
 */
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
        <ol className="lines coming-lines">
          {upcoming.map((event) => {
            const person = event.personName
              ? people.find((p) => p.key === personKey(event.personName!))
              : undefined;
            const give = person?.turn.kind === "yours" ? person.turn.suggested : null;
            const date = new Date(`${event.date}T00:00:00Z`);
            const when = whenFromToday(event.date, today);
            return (
              <li key={event.id}>
                <button className="line pencil" onClick={() => onOpen(event)}>
                  <span className="event-date" aria-hidden="true">
                    <span className="event-day">{date.getUTCDate()}</span>
                    <span className="event-month">{monthName.format(date)}</span>
                  </span>
                  <span className="line-body">
                    <span className="line-name">{event.title}</span>
                    <span className="line-meta">
                      <span className="visually-hidden">
                        {date.getUTCDate()} {monthName.format(date)},{" "}
                      </span>
                      {event.personName ? `${when}, ${event.personName}` : when}
                    </span>
                  </span>
                  {give !== null && (
                    <span className="suggest-tag" title="Suggested amount to give">
                      Give {formatRupees(give)}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <ReminderSignup familyGroup={familyGroup} />
    </section>
  );
}
