import { decodeProfile } from "@/lib/profile-url";
import AreasScreen from "./AreasScreen";

export default async function AreasPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  return <AreasScreen profile={decodeProfile(p)} />;
}
