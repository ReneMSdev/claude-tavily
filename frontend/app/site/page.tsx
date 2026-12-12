import { decodeProfile } from "@/lib/profile-url";
import SiteScreen from "./SiteScreen";

export default async function SitePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; address?: string }>;
}) {
  const { p, address } = await searchParams;
  return <SiteScreen profile={decodeProfile(p)} address={(address ?? "").trim()} />;
}
