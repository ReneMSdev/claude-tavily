import { decodeNotes, decodeProfile } from "@/lib/profile-url";
import PlanScreen from "./PlanScreen";

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; n?: string; address?: string }>;
}) {
  const { p, n, address } = await searchParams;
  return <PlanScreen notes={decodeNotes(n)} profile={decodeProfile(p)} address={(address ?? "").trim() || null} />;
}
