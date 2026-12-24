export default function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      Loading this school's evaluations…
      <div className="bar" style={{ width: "40%" }} />
      <div className="bar" style={{ width: "95%" }} />
      <div className="bar" style={{ width: "85%" }} />
    </div>
  );
}
