import { SignUp } from "@clerk/nextjs";
import { isPaidPlan } from "@/lib/billing-plan";

// "?plan=individual|club" (from the pricing cards on the front page) carries the choice through sign-up
// and straight into the account setup screen; without it, new coaches choose a plan after signing up.
export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <SignUp {...(isPaidPlan(plan) ? { forceRedirectUrl: `/start?plan=${plan}` } : {})} />
    </div>
  );
}
