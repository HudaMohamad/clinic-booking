"use client";
import { PatientEditor } from "@/features/clinic/clinic-screens";
import { useRouter } from "@/i18n/navigation";
export default function Page() {
  const router = useRouter();
  return <PatientEditor open onClose={() => router.push("/patients")} />;
}
