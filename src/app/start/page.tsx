import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { StartAccountClient } from "@/components/start-account-client";
import { isPaidPlan } from "@/lib/billing-plan";

// Where a new coach chooses "individual coach" or "club" and sets up their account. Outside the (app)
// layout because the coach doesn't belong to a club yet. ?plan=individual|club picks the starting card.
export default async function StartPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-up");
  const { plan } = await searchParams;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <Logo className="text-xl sm:text-2xl" />
        <UserButton />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-10">
        <StartAccountClient initialPlan={isPaidPlan(plan) ? plan : "individual"} />
      </main>
    </div>
  );
}
