"use client";
import dynamic from "next/dynamic";
const CalendarScreen = dynamic(() => import("@/features/calendar/calendar-screen").then((mod) => mod.CalendarScreen), { ssr: false });
export default function Page() { return <CalendarScreen />; }
