import { Authenticator } from "@aws-amplify/ui-react";
import FamilyGate from "./components/FamilyGate";

function AuthHeader() {
  return (
    <div className="auth-header">
      <h1 className="wordmark">Shagun Ledger</h1>
      <p>Your family's shagun register, shared and searchable.</p>
    </div>
  );
}

export default function App() {
  return (
    <Authenticator components={{ Header: AuthHeader }} loginMechanisms={["email"]}>
      {({ signOut, user }) => (
        <FamilyGate userId={user?.userId ?? ""} signOut={() => signOut?.()} />
      )}
    </Authenticator>
  );
}
