import { decodeProfile } from "@/lib/profile-url";
import DescribeScreen from "./DescribeScreen";

export default async function Home({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  return <DescribeScreen initialProfile={decodeProfile(p)} />;
}
