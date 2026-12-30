"use client";
export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <main style={{ padding: "10vw" }}>
      <h2>Workspace unavailable</h2>
      <p>Check your connection and try again.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
