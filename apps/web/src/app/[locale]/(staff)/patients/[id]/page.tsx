"use client";
import { PatientProfile } from "@/features/clinic/clinic-screens";
import { useParams } from "next/navigation";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <PatientProfile id={params.id} />;
}
