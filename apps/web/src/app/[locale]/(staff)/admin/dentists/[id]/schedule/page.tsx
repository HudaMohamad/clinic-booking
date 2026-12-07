"use client";
import { ScheduleEditor } from "@/features/clinic/clinic-screens";
import { useParams } from "next/navigation";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <ScheduleEditor id={params.id} />;
}
