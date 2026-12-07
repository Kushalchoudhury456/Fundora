import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/authorization";
import { getRoleLandingPath } from "@/lib/auth/roles";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-[#f3f5f2] p-6">
          <p className="text-sm font-medium text-slate-600">Loading Fundora…</p>
        </main>
      }
    >
      <HomeRedirect />
    </Suspense>
  );
}

async function HomeRedirect(): Promise<never> {
  const user = await getCurrentUser();
  return redirect(user ? getRoleLandingPath(user.role) : "/login");
}
