"use client";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="gate">
      <div>
        <h1>The page hit a problem</h1>
        <p>The game is still running and nothing is lost.</p>
        <button className="primary" onClick={() => retry()}>Try again</button>
        <button className="quiet" onClick={() => location.reload()}>Reload the page</button>
      </div>
    </main>
  );
}
