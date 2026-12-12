import { decodeNotes, decodeProfile } from "@/lib/profile-url";
import SiteScreen from "./SiteScreen";
import TopSitesScreen from "./TopSitesScreen";

export default async function SitePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; n?: string; l?: string; address?: string }>;
}) {
  const { p, n, l, address } = await searchParams;
  const addr = (address ?? "").trim();
  // No address yet: show the top sites to choose from. With one: its full report.
  if (!addr) return <TopSitesScreen profile={decodeProfile(p)} notes={decodeNotes(n)} layersParam={l ?? null} />;
  return <SiteScreen notes={decodeNotes(n)} profile={decodeProfile(p)} address={addr} />;
}
