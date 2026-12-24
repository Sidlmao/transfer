export default function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      Finding approved outside courses…
      <div className="bar" style={{ width: "50%" }} />
      <div className="bar" style={{ width: "95%" }} />
      <div className="bar" style={{ width: "95%" }} />
      <div className="bar" style={{ width: "80%" }} />
    </div>
  );
}
