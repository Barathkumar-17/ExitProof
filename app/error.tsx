"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="max-w-xl rounded-lg border border-line bg-surface p-6">
      <h1>This page did not load</h1>
      <p className="mt-2 text-muted">Check that the app is set up, then try again.</p>
      <button type="button" onClick={retry} className="mt-4 rounded bg-action px-4 py-2 font-medium text-white">Try again</button>
    </div>
  );
}
