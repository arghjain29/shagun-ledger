import { useCallback, useEffect, useState } from "react";
import { client, firstError } from "../lib/client";

type Status = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; email: string; status: string };

/** Shows whether this person gets reminder emails, and lets them turn them on (Amazon SNS). */
export default function ReminderSignup({ familyGroup }: { familyGroup: string }) {
  const [state, setState] = useState<Status>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    const { data, errors } = await client.queries.reminderStatus({ familyGroup });
    const err = firstError(errors);
    setState(err || !data ? { kind: "error", message: err ?? "Couldn't check reminders." } : { kind: "ready", ...data });
  }, [familyGroup]);

  useEffect(() => {
    void check();
  }, [check]);

  async function subscribe() {
    setBusy(true);
    const { data, errors } = await client.mutations.subscribeReminders({ familyGroup });
    const err = firstError(errors);
    setState(err || !data ? { kind: "error", message: err ?? "Couldn't turn on reminders." } : { kind: "ready", ...data });
    setBusy(false);
  }

  async function recheck() {
    setBusy(true);
    await check();
    setBusy(false);
  }

  if (state.kind === "loading") return null;
  if (state.kind === "error") {
    return (
      <p className="reminder-line">
        {state.message}{" "}
        <button className="link-btn" onClick={recheck} disabled={busy}>
          Try again
        </button>
      </p>
    );
  }

  if (state.status === "confirmed") {
    return <p className="reminder-line">Reminders are emailed to {state.email} 3 days before each event.</p>;
  }

  if (state.status === "pending") {
    return (
      <p className="reminder-line reminder-pending">
        Check {state.email} for an email from AWS Notifications and click <strong>Confirm subscription</strong>.{" "}
        <button className="link-btn" onClick={recheck} disabled={busy}>
          {busy ? "Checking…" : "I've confirmed"}
        </button>
      </p>
    );
  }

  return (
    <p className="reminder-line">
      <button className="btn btn-small" onClick={subscribe} disabled={busy}>
        {busy ? "Turning on…" : "Email me reminders"}
      </button>
      <span>Get an email 3 days before each event, with what to give.</span>
    </p>
  );
}
