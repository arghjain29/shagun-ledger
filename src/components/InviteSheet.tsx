import { useState } from "react";
import type { Family } from "../lib/client";
import { displayCode } from "../lib/invite";
import Sheet from "./Sheet";

export default function InviteSheet({ family, onClose }: { family: Family; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const code = displayCode(family.inviteCode);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Sheet title="Invite family" onClose={onClose}>
      <p>
        Share this code with family members. After they sign up, they choose "Join your family's register"
        and type it in.
      </p>
      <p className="invite-code" aria-label={`Invite code ${family.inviteCode.split("").join(" ")}`}>
        {code}
      </p>
      <button className="btn btn-primary" onClick={copy}>
        {copied ? "Copied" : "Copy code"}
      </button>
    </Sheet>
  );
}
