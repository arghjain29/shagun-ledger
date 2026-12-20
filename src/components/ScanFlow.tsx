import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from "react";
import { client, firstError, type Direction, type Family } from "../lib/client";
import { formatRupees, todayIso } from "../lib/format";
import { prepareImage } from "../lib/image";

interface Props {
  family: Family;
  userId: string;
  onCancel: () => void;
  /** IDs of the entries created, so the register can highlight them. */
  onSaved: (count: number, ids: string[]) => void;
}

interface ReviewRow {
  key: string;
  include: boolean;
  personName: string;
  place: string;
  amount: string;
  confidence: number | null;
}

type Stage =
  | { kind: "pick" }
  | { kind: "reading"; previewUrl: string }
  | { kind: "review"; previewUrl: string; photoKey: string; unmatched: string[] };

/** Below this, Textract wasn't sure of at least one word in the row. */
const LOW_CONFIDENCE = 0.8;

let rowCounter = 0;
const newKey = () => `row-${++rowCounter}`;

/**
 * Page titles like "Rohit ki Shaadi 26/11/2023" become the occasion and date
 * for every row on the page.
 */
function suggestOccasion(lines: string[]): { occasion: string; date: string | null; line: string } | null {
  for (const line of lines) {
    const m = line.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
    if (!m) continue;
    const [day, month] = [Number(m[1]), Number(m[2])];
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (day < 1 || day > 31 || month < 1 || month > 12) continue;
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const occasion = line.replace(m[0], "").replace(/\s+/g, " ").trim();
    return { occasion, date, line };
  }
  return null;
}

const hasCamera = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export default function ScanFlow({ family, userId, onCancel, onSaved }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  function onPicked(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same photo again
    if (file) void read(file);
  }
  const [stage, setStage] = useState<Stage>({ kind: "pick" });
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [direction, setDirection] = useState<Direction>("received");
  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const previewUrl = stage.kind === "pick" ? null : stage.previewUrl;
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function read(file: File) {
    setError(null);
    let prepared;
    try {
      prepared = await prepareImage(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setStage({ kind: "reading", previewUrl: prepared.previewUrl });

    const { data, errors } = await client.mutations.scanPage({
      familyGroup: family.familyGroup,
      imageBase64: prepared.base64,
    });
    const err = firstError(errors);
    if (err || !data) {
      setError(err ?? "The page couldn't be read. Try again in better light.");
      setStage({ kind: "pick" });
      return;
    }

    const suggestion = suggestOccasion(data.unmatchedLines);
    if (suggestion) {
      setEventName(suggestion.occasion);
      if (suggestion.date) setEventDate(suggestion.date);
    }

    setRows(
      data.rows.map((r) => ({
        key: newKey(),
        include: true,
        personName: r.personName,
        place: r.place ?? "",
        amount: String(r.amount),
        confidence: r.confidence,
      })),
    );
    setStage({
      kind: "review",
      previewUrl: prepared.previewUrl,
      photoKey: data.photoKey,
      unmatched: data.unmatchedLines.filter((l) => l !== suggestion?.line),
    });
  }

  function updateRow(key: string, patch: Partial<ReviewRow>) {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow(personName = "") {
    setRows((current) => [
      ...current,
      { key: newKey(), include: true, personName, place: "", amount: "", confidence: null },
    ]);
  }

  function addUnmatched(line: string) {
    if (stage.kind !== "review") return;
    addRow(line.replace(/^\d{1,3}[.)]\s*/, ""));
    setStage({ ...stage, unmatched: stage.unmatched.filter((l) => l !== line) });
  }

  const included = rows.filter((r) => r.include);
  const total = included.reduce((sum, r) => sum + (Number(r.amount.replace(/[,\s₹]/g, "")) || 0), 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (stage.kind !== "review") return;

    const entries = [];
    for (const r of included) {
      const amount = Number(r.amount.replace(/[,\s₹]/g, ""));
      if (!r.personName.trim()) {
        setError("Every ticked row needs a name. Fill it in or untick the row.");
        return;
      }
      if (!Number.isInteger(amount) || amount <= 0) {
        setError(`Check the amount for ${r.personName.trim()}: use whole rupees, like 1100.`);
        return;
      }
      entries.push({
        familyGroup: family.familyGroup,
        personName: r.personName.trim(),
        place: r.place.trim() || null,
        amount,
        direction,
        eventName: eventName.trim() || null,
        eventDate: eventDate || null,
        photoKey: stage.photoKey,
        confidence: r.confidence,
        addedBy: userId,
      });
    }
    if (entries.length === 0) {
      setError("Tick at least one row to add.");
      return;
    }

    setSaving(true);
    setError(null);
    const results = await Promise.all(entries.map((entry) => client.models.Entry.create(entry)));
    const failed = results.filter((r) => firstError(r.errors) || !r.data).length;
    setSaving(false);

    if (failed > 0) {
      // Keep the screen so nothing typed is lost; saved rows are already in the register.
      setError(`${entries.length - failed} saved, ${failed} couldn't be saved. Try "Add" again for the rest.`);
      const savedNames = new Set(results.filter((r) => r.data).map((r) => r.data!.personName));
      setRows((current) => current.filter((r) => !(r.include && savedNames.has(r.personName.trim()))));
      return;
    }
    onSaved(entries.length, results.map((r) => r.data!.id));
  }

  return (
    <div className="scan">
      <div className="scan-bar">
        <button className="link-btn" onClick={onCancel} disabled={saving}>
          Back to register
        </button>
        <h2>Scan a notebook page</h2>
      </div>

      <input ref={fileInput} type="file" accept="image/*" className="visually-hidden" onChange={onPicked} />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        onChange={onPicked}
      />

      {stage.kind === "pick" && (
        <div className="scan-pick">
          <p className="hand">One page at a time.</p>
          <p>
            Lay the page flat in good light and fit the whole page in the frame. You'll check every row before
            anything is saved.
          </p>
          <div className="scan-pick-actions">
            {hasCamera && (
              <button className="btn btn-primary" onClick={() => cameraInput.current?.click()}>
                Take a photo
              </button>
            )}
            <button
              className={hasCamera ? "btn" : "btn btn-primary"}
              onClick={() => fileInput.current?.click()}
            >
              Choose a photo
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {stage.kind !== "pick" && (
        <div className="scan-layout">
          <figure className={`scan-photo${stage.kind === "reading" ? " is-reading" : ""}`}>
            <img src={stage.previewUrl} alt="The notebook page you scanned" />
            {stage.kind === "reading" && (
              <figcaption className="scan-reading" role="status">
                Reading the page…
              </figcaption>
            )}
          </figure>

          {stage.kind === "review" && (
            <form className="scan-review" onSubmit={save}>
              <p className="scan-summary">
                {rows.length === 0
                  ? "No names with amounts were found. Add them below, or try a sharper photo."
                  : `Found ${rows.length} ${rows.length === 1 ? "entry" : "entries"}. Check each one against the photo.`}
              </p>

              <fieldset className="toggle">
                <legend className="visually-hidden">Did your family receive or give these?</legend>
                <label className={direction === "received" ? "on" : ""}>
                  <input
                    type="radio"
                    name="scan-direction"
                    checked={direction === "received"}
                    onChange={() => setDirection("received")}
                  />
                  We received these
                </label>
                <label className={direction === "given" ? "on" : ""}>
                  <input
                    type="radio"
                    name="scan-direction"
                    checked={direction === "given"}
                    onChange={() => setDirection("given")}
                  />
                  We gave these
                </label>
              </fieldset>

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
                  <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
                </label>
              </div>

              <ol className="scan-rows">
                {rows.map((r, i) => {
                  const unsure = r.confidence !== null && r.confidence < LOW_CONFIDENCE;
                  return (
                    <li
                      key={r.key}
                      className={`scan-row${unsure ? " unsure" : ""}${r.include ? "" : " skipped"}`}
                      style={{ "--i": Math.min(i, 12) } as CSSProperties}
                    >
                      <label className="scan-include">
                        <input
                          type="checkbox"
                          checked={r.include}
                          onChange={(e) => updateRow(r.key, { include: e.target.checked })}
                        />
                        <span className="visually-hidden">Add {r.personName || "this row"}</span>
                      </label>
                      <input
                        className="hand-input scan-name"
                        value={r.personName}
                        onChange={(e) => updateRow(r.key, { personName: e.target.value })}
                        placeholder="Name"
                        aria-label="Name"
                      />
                      <input
                        className="hand-input scan-amount"
                        value={r.amount}
                        onChange={(e) => updateRow(r.key, { amount: e.target.value })}
                        inputMode="numeric"
                        placeholder="₹"
                        aria-label="Amount in rupees"
                      />
                      <input
                        className="scan-place"
                        value={r.place}
                        onChange={(e) => updateRow(r.key, { place: e.target.value })}
                        placeholder="Village, city or relation"
                        aria-label="Village, city or relation"
                      />
                      {unsure && <span className="scan-flag">Hard to read. Check this one against the photo.</span>}
                    </li>
                  );
                })}
              </ol>

              <button type="button" className="link-btn" onClick={() => addRow()}>
                Add a row by hand
              </button>

              {stage.unmatched.length > 0 && (
                <details className="scan-unmatched">
                  <summary>
                    {stage.unmatched.length} {stage.unmatched.length === 1 ? "line" : "lines"} without a name and
                    amount
                  </summary>
                  <ul>
                    {stage.unmatched.map((line) => (
                      <li key={line}>
                        <span>{line}</span>
                        <button type="button" className="link-btn" onClick={() => addUnmatched(line)}>
                          Add as a row
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}

              <div className="scan-actions">
                <button type="button" className="btn" onClick={() => fileInput.current?.click()} disabled={saving}>
                  Scan a different photo
                </button>
                <button className="btn btn-primary" disabled={saving || included.length === 0}>
                  {saving
                    ? "Adding…"
                    : `Add ${included.length} ${included.length === 1 ? "entry" : "entries"} (${formatRupees(total)})`}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
