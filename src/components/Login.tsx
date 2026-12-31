import { type SubmitEvent, useState } from "react";
import { api } from "@/lib/client";

export function Login({ admin, onToken }: { admin?: boolean; onToken: (token: string) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { token } = await api<{ token: string }>("login", { admin, name: form.get("name"), password: form.get("password") });
      onToken(token);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="gate">
      <form onSubmit={submit}>
        <h1>{admin ? "Game admin" : "Hide and seek"}</h1>
        <p>{admin ? "Start, pause and end rounds." : "One Bay Area. One team hiding, everyone else looking."}</p>
        {!admin && <label>Your name<input name="name" required maxLength={24} autoComplete="nickname" aria-describedby="name-hint" /></label>}
        {!admin && <p id="name-hint" className="reason">Played already? Use the same name to get back in.</p>}
        <label>{admin ? "Admin password" : "Game password"}<input name="password" type="password" required autoComplete="current-password" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Joining…" : admin ? "Sign in" : "Join"}</button>
      </form>
    </main>
  );
}
