import { decodeNotes, decodeProfile } from "@/lib/profile-url";
import AreasScreen from "./AreasScreen";

export default async function AreasPage({ searchParams }: { searchParams: Promise<{ p?: string; n?: string; l?: string }> }) {
  const { p, n, l } = await searchParams;
  return <AreasScreen notes={decodeNotes(n)} profile={decodeProfile(p)} layersParam={l ?? null} />;
}
