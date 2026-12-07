"use client";
import { AppointmentForm } from "@/features/appointments/appointment-form";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function Form() {
  const params = useSearchParams();
  return <AppointmentForm preset={{ patientId: params.get("patient") || undefined, dentistId: params.get("dentist") || undefined, at: params.get("at") || undefined, rescheduleId: params.get("reschedule") || undefined }} />;
}

export default function Page() {
  return <Suspense><Form /></Suspense>;
}
