import { useId, useState, type FormEvent } from "react";
import { client, firstError, type UpcomingEvent } from "../lib/client";
import { todayIso } from "../lib/format";
import Sheet from "./Sheet";

interface Props {
  event: UpcomingEvent | null;
  familyGroup: string;
  /** Names already in the register, offered as suggestions so reminders can find their history. */
  knownPeople: string[];
  onClose: () => void;
  onSaved: () => void;
}

export default function EventSheet({ event, familyGroup, knownPeople, onClose, onSaved }: Props) {
  const editing = event !== null;
  const listId = useId();
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event?.date ?? "");
  const [personName, setPersonName] = useState(event?.personName ?? "");
  const [busy, setBusy] = useState<"save" | "delete" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ sentTo: number; subject: string; message: string } | null>(null);

  async function sendNow() {
    if (!event) return;
    setBusy("send");
    setError(null);
    const { data, errors } = await client.mutations.sendReminderNow({ eventId: event.id });
    const err = firstError(errors);
    if (err || !data) setError(err ?? "Couldn't send the reminder.");
    else setSent(data);
    setBusy(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (date < todayIso()) {
      setError("Pick today or a later date. Past events go in the register as entries.");
      return;
    }
    setBusy("save");
    setError(null);

    const person = personName.trim() || null;
    const changedDate = editing && event.date !== date;
    const { errors } = editing
      ? await client.models.UpcomingEvent.update({
          id: event.id,
          familyGroup,
          title: title.trim(),
          date,
          personName: person,
          // A new date deserves a new reminder.
          ...(changedDate ? { remindedAt: null } : {}),
        })
      : await client.models.UpcomingEvent.create({ familyGroup, title: title.trim(), date, personName: person });

    const err = firstError(errors);
    if (err) {
      setError(err);
      setBusy(null);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!event) return;
    setBusy("delete");
    setError(null);
    const { errors } = await client.models.UpcomingEvent.delete({ id: event.id });
    const err = firstError(errors);
    if (err) {
      setError(err);
      setBusy(null);
      return;
    }
    onSaved();
  }

  return (
    <Sheet title={editing ? "Edit event" : "Add an upcoming event"} onClose={onClose}>
      <form className="entry-form" onSubmit={save}>
        <label className="field">
          <span>What's the occasion?</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Sharma ji's daughter's wedding"
            required
            maxLength={120}
          />
        </label>

        <label className="field">
          <span>Date</span>
          <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <label className="field">
          <span>Whose family is it? (optional)</span>
          <input
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            placeholder="Sharma ji"
            list={listId}
            maxLength={120}
            className="hand-input"
          />
          <datalist id={listId}>
            {knownPeople.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <p className="field-hint">
          Use the same name as in your register, and the reminder will include what they gave you.
        </p>

        {editing && (
          <div className="send-now">
            <button type="button" className="btn" onClick={sendNow} disabled={busy !== null}>
              {busy === "send" ? "Sending…" : "Send reminder now"}
            </button>
            {event.remindedAt && !sent && <span className="field-hint">A reminder was already sent for this event.</span>}
          </div>
        )}

        {sent && (
          <div className="sent-preview" role="status">
            <p className="sent-status">
              {sent.sentTo > 0
                ? `Emailed to ${sent.sentTo} ${sent.sentTo === 1 ? "person" : "people"}.`
                : "Nobody has confirmed email reminders yet, so nothing was sent. This is what the email says:"}
            </p>
            <p className="sent-subject">{sent.subject}</p>
            <pre className="sent-message">{sent.message}</pre>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          {editing && (
            <button type="button" className="btn btn-danger" onClick={remove} disabled={busy !== null}>
              {busy === "delete" ? "Deleting…" : "Delete event"}
            </button>
          )}
          <button className="btn btn-primary" disabled={busy !== null}>
            {busy === "save" ? "Saving…" : editing ? "Save changes" : "Add event"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
