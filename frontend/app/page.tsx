import { redirect } from "next/navigation";
import React, { Suspense } from "react";
import { getServerSessionUser } from "@/lib/serverAuth";

async function RootRedirect(): Promise<React.ReactNode> {
  const user = await getServerSessionUser();
  redirect(user ? "/jobs" : "/login");
  return null;
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <RootRedirect />
    </Suspense>
  );
}
