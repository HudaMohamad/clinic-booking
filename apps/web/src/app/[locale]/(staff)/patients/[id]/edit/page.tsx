"use client";
import { PatientEditor } from "@/features/clinic/clinic-screens";
import { useRouter } from "@/i18n/navigation";
import { useParams } from "next/navigation";
export default function Page() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  return <PatientEditor open patientId={params.id} onClose={() => router.push("/patients/" + params.id)} />;
}
