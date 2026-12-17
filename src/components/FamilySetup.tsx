import { useState, type FormEvent } from "react";
import { client, firstError } from "../lib/client";

interface Props {
  onDone: () => Promise<void>;
  signOut: () => void;
}

export default function FamilySetup({ onDone, signOut }: Props) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "create" | "join", e: FormEvent) {
    e.preventDefault();
    setBusy(kind);
    setError(null);
    try {
      const { errors } =
        kind === "create"
          ? await client.mutations.startFamily({ name })
          : await client.mutations.joinFamily({ inviteCode: code });
      const err = firstError(errors);
      if (err) throw new Error(err);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  }

  return (
    <main className="setup">
      <h1 className="wordmark">Shagun Ledger</h1>

      <form className="setup-card" onSubmit={(e) => run("create", e)}>
        <h2>Start your family's register</h2>
        <p>You'll get an invite code to share with the rest of the family.</p>
        <label className="field">
          <span>Family name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="The Jain family"
            required
            maxLength={80}
          />
        </label>
        <button className="btn btn-primary" disabled={busy !== null}>
          {busy === "create" ? "Creating…" : "Create register"}
        </button>
      </form>

      <form className="setup-card" onSubmit={(e) => run("join", e)}>
        <h2>Join your family's register</h2>
        <p>Ask whoever started it for the 10-character invite code.</p>
        <label className="field">
          <span>Invite code</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7RM2-QX9TB"
            required
            minLength={10}
            maxLength={13}
            autoCapitalize="characters"
            className="code-input"
          />
        </label>
        <button className="btn" disabled={busy !== null}>
          {busy === "join" ? "Joining…" : "Join register"}
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button className="link-btn" onClick={signOut}>
        Sign out
      </button>
    </main>
  );
}
