import { useCallback, useEffect, useState } from "react";
import { client, firstError, getFamilyGroups, type Family } from "../lib/client";
import FamilySetup from "./FamilySetup";
import Ledger from "./Ledger";

type State =
  | { kind: "loading" }
  | { kind: "no-family" }
  | { kind: "ready"; family: Family }
  | { kind: "error"; message: string };

interface Props {
  userId: string;
  signOut: () => void;
}

/** Finds the signed-in person's family, or asks them to start or join one. */
export default function FamilyGate({ userId, signOut }: Props) {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async (forceRefresh: boolean) => {
    setState({ kind: "loading" });
    try {
      const groups = await getFamilyGroups(forceRefresh);
      if (groups.length === 0) {
        setState({ kind: "no-family" });
        return;
      }
      const { data, errors } = await client.models.Family.listFamilyByFamilyGroup({
        familyGroup: groups[0],
      });
      const err = firstError(errors);
      if (err) throw new Error(err);
      if (!data[0]) {
        setState({ kind: "no-family" });
        return;
      }
      setState({ kind: "ready", family: data[0] });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  switch (state.kind) {
    case "loading":
      return <p className="status-line">Opening your register…</p>;
    case "error":
      return (
        <div className="setup">
          <p className="error" role="alert">
            Couldn't load your family: {state.message}
          </p>
          <button className="btn" onClick={() => void load(true)}>
            Try again
          </button>
        </div>
      );
    case "no-family":
      // A new group only shows up in the token after a refresh.
      return <FamilySetup onDone={() => load(true)} signOut={signOut} />;
    case "ready":
      return <Ledger family={state.family} userId={userId} signOut={signOut} />;
  }
}
