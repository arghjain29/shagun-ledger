import { useState, type FormEvent } from "react";
import { client, firstError, type Direction, type Entry } from "../lib/client";
import { todayIso } from "../lib/format";
import Sheet from "./Sheet";

interface Props {
  entry: Entry | null;
  familyGroup: string;
  userId: string;
  onClose: () => void;
  /** Called with the saved entry's ID (none after a delete). */
  onSaved: (id?: string) => void;
}

export default function EntrySheet({ entry, familyGroup, userId, onClose, onSaved }: Props) {
  const editing = entry !== null;
  const [personName, setPersonName] = useState(entry?.personName ?? "");
  const [place, setPlace] = useState(entry?.place ?? "");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [direction, setDirection] = useState<Direction>(entry?.direction ?? "received");
  const [eventName, setEventName] = useState(entry?.eventName ?? "");
  const [eventDate, setEventDate] = useState(entry?.eventDate ?? todayIso());
  const [note, setNote] = useState(entry?.note ?? "");
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const rupees = Number(amount.replace(/[,\s₹]/g, ""));
    if (!Number.isInteger(rupees) || rupees <= 0) {
      setError("Enter the amount in whole rupees, like 1100.");
      return;
    }
    setBusy("save");
    setError(null);

    const fields = {
      personName: personName.trim(),
      place: place.trim() || null,
      amount: rupees,
      direction,
      eventName: eventName.trim() || null,
      eventDate: eventDate || null,
      note: note.trim() || null,
    };

    const { data, errors } = editing
      ? await client.models.Entry.update({ id: entry.id, familyGroup, ...fields })
      : await client.models.Entry.create({ familyGroup, addedBy: userId, ...fields });

    const err = firstError(errors);
    if (err) {
      setError(err);
      setBusy(null);
      return;
    }
    onSaved(data?.id);
  }

  async function remove() {
    if (!entry) return;
    setBusy("delete");
    setError(null);
    const { errors } = await client.models.Entry.delete({ id: entry.id });
    const err = firstError(errors);
    if (err) {
      setError(err);
      setBusy(null);
      return;
    }
    onSaved();
  }

  return (
    <Sheet title={editing ? "Edit entry" : "Add entry"} onClose={onClose}>
      <form className="entry-form" onSubmit={save}>
        <fieldset className="toggle">
          <legend className="visually-hidden">Did your family receive or give this shagun?</legend>
          <label className={direction === "received" ? "on" : ""}>
            <input
              type="radio"
              name="direction"
              value="received"
              checked={direction === "received"}
              onChange={() => setDirection("received")}
            />
            We received
          </label>
          <label className={direction === "given" ? "on" : ""}>
            <input
              type="radio"
              name="direction"
              value="given"
              checked={direction === "given"}
              onChange={() => setDirection("given")}
            />
            We gave
          </label>
        </fieldset>

        <label className="field">
          <span>{direction === "received" ? "Who gave it" : "Who you gave it to"}</span>
          <input
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            placeholder="Sharma ji"
            required
            maxLength={120}
            className="hand-input"
          />
        </label>

        <label className="field">
          <span>Amount (₹)</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            placeholder="2100"
            required
            className="hand-input"
          />
        </label>

        <label className="field">
          <span>Village, city or relation</span>
          <input
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="Meerut, Papa's office"
            maxLength={120}
          />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Occasion</span>
            <input
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder="Rohit's wedding"
              maxLength={120}
            />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={eventDate ?? ""} onChange={(e) => setEventDate(e.target.value)} />
          </label>
        </div>

        <label className="field">
          <span>Note</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Also gave a suit piece"
            maxLength={300}
          />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          {editing && (
            <button type="button" className="btn btn-danger" onClick={remove} disabled={busy !== null}>
              {busy === "delete" ? "Deleting…" : "Delete entry"}
            </button>
          )}
          <button className="btn btn-primary" disabled={busy !== null}>
            {busy === "save" ? "Saving…" : editing ? "Save changes" : "Save entry"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
