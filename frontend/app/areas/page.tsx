import { decodeNotes, decodeProfile } from "@/lib/profile-url";
import AreasScreen from "./AreasScreen";

export default async function AreasPage({ searchParams }: { searchParams: Promise<{ p?: string; n?: string }> }) {
  const { p, n } = await searchParams;
  return <AreasScreen notes={decodeNotes(n)} profile={decodeProfile(p)} />;
}
