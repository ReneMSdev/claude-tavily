import Logo from "@/components/Logo";
import SearchBar from "@/components/SearchBar";

export default function Home() {
  return (
    <main className="home">
      <Logo size="large" />
      <SearchBar autoFocus />
      <p className="home-hint">Results from the live web via Tavily</p>
    </main>
  );
}
