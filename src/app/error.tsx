"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 max-w-sm text-sm text-subtle">{error.message}</p>
        <button type="button" onClick={reset} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
          Try again
        </button>
      </div>
    </div>
  );
}
