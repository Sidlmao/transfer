import SearchBox from "@/components/SearchBox";

export const revalidate = 3600;

export default async function Home({ searchParams }: { searchParams: Promise<{ mode?: string; q?: string }> }) {
  const sp = await searchParams;
  const mode = sp.mode === "school" ? "school" : "neu";
  return (
    <>
      <h1>Which outside courses already count toward a Northeastern course?</h1>
      <p className="muted">
        Type a Northeastern course and see every course at another school that Northeastern has already approved as
        equivalent. Or start from a school you can attend and see what its courses count as.
      </p>
      <SearchBox initialMode={mode} initialQuery={sp.q ?? ""} />
    </>
  );
}
