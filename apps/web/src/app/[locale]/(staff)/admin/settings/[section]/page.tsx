"use client";
import { SettingsScreen } from "@/features/clinic/clinic-screens";
import { useParams } from "next/navigation";
export default function Page() {
  const params = useParams<{ section: string }>();
  return <SettingsScreen section={params.section} />;
}
