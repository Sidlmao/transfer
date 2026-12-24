import Link from "next/link";

export default function NotFound() {
  return (
    <div className="empty">
      <h1>Page not found</h1>
      <p>That school code or page is not in the list. <Link href="/">Back to search</Link>.</p>
    </div>
  );
}
