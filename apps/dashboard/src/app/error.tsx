"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="container">
      <h1>Unable to load this page</h1>
      <p>Please check your connection and try again.</p>
      <button onClick={reset}>Try again</button>
    </div>
  );
}
