import { decodeNotes, decodeProfile } from "@/lib/profile-url";
import SiteScreen from "./SiteScreen";

export default async function SitePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; n?: string; address?: string }>;
}) {
  const { p, n, address } = await searchParams;
  return <SiteScreen notes={decodeNotes(n)} profile={decodeProfile(p)} address={(address ?? "").trim()} />;
}
