import { decodeProfile } from "@/lib/profile-url";
import PlanScreen from "./PlanScreen";

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; address?: string }>;
}) {
  const { p, address } = await searchParams;
  return <PlanScreen profile={decodeProfile(p)} address={(address ?? "").trim() || null} />;
}
