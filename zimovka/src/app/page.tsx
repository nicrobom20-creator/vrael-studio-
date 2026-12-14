"use client";
import dynamic from "next/dynamic";

const Experience = dynamic(() => import("@/z/Experience"), { ssr: false });

export default function Page() {
  return <Experience />;
}
