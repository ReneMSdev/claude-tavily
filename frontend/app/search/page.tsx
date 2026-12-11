import { Suspense } from "react";
import Logo from "@/components/Logo";
import SearchBar from "@/components/SearchBar";
import Results from "./Results";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();

  return (
    <>
      <header className="results-header">
        <Logo size="small" />
        <SearchBar initialQuery={query} compact />
      </header>
      <main className="results-main">
        {query ? (
          <Suspense key={query} fallback={<p className="status">Searching…</p>}>
            <Results query={query} />
          </Suspense>
        ) : (
          <p className="status">Type something to search.</p>
        )}
      </main>
    </>
  );
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  return { title: q ? `${q} - Tavily Search` : "Tavily Search" };
}
