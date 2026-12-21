"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Shown when a server component throws (typically the database is unreachable). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="empty">
      <h1>Search is temporarily unavailable</h1>
      <p>The database did not answer. This usually clears up in a minute.</p>
      <p>
        <button type="button" onClick={reset}>Try again</button> or <Link href="/">go back to the home page</Link>.
        {error.digest ? <span className="muted small"> Reference: {error.digest}</span> : null}
      </p>
    </div>
  );
}
