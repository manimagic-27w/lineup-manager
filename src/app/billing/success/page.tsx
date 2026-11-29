import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { syncCheckoutSession } from "@/lib/billing";

// Stripe sends the coach here after checkout. Reading the session from Stripe right now means access
// starts immediately instead of waiting for the webhook.
export default async function BillingSuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { userId, orgId } = await auth();
  if (!userId) redirect("/sign-in");
  if (!orgId) redirect("/select-org");
  const { session_id } = await searchParams;
  if (session_id) {
    try {
      await syncCheckoutSession(session_id, orgId);
    } catch {
      // The webhook will catch up; the billing page shows the real status either way.
      redirect("/billing");
    }
  }
  redirect("/");
}
