export default function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      Loading…
      <div className="bar" style={{ width: "60%" }} />
      <div className="bar" style={{ width: "90%" }} />
      <div className="bar" style={{ width: "75%" }} />
    </div>
  );
}
