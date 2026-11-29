import Link from "next/link";
import { redirect } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { OrgSwitcher } from "@/components/org-switcher";
import { requireOrgSession } from "@/lib/auth";
import { getClubGender } from "@/lib/club";
import { isCurrentUserPlatformAdmin } from "@/lib/platform";
import { getSubscription, toSubLike } from "@/lib/billing";
import { accessFor, bannerFor } from "@/lib/billing-plan";
import { BillingBanner } from "@/components/billing-banner";
import { getPendingMergeInvites } from "@/lib/merge-invites";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireOrgSession();
  // A brand-new club picks girls or boys once before anything else.
  if ((await getClubGender(session.orgId)) === null) redirect("/club-setup");
  const isAdmin = session.has({ role: "org:admin" });
  const isPlatformAdmin = await isCurrentUserPlatformAdmin();

  // Subscription: a lapsed account is read-only for 30 days (banner), then locked (billing page).
  // Clubs from before billing have no row and are never affected.
  const subRow = await getSubscription(session.orgId);
  const sub = subRow ? toSubLike(subRow) : null;
  if (accessFor(sub) === "locked" && !isPlatformAdmin) redirect("/billing");
  const banner = bannerFor(sub);
  // An individual coach whose club invited them to merge sees a banner with the link.
  const mergeInvites = subRow?.plan === "individual" && isAdmin ? await getPendingMergeInvites() : [];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 print:hidden">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="Lineup Manager home">
            <Logo className="text-xl sm:text-2xl" />
          </Link>
          <OrgSwitcher />
        </div>
        <div className="flex items-center gap-4">
          <Link href="/welcome" className="text-sm font-medium text-slate-600 hover:text-brand-blue">
            Getting started
          </Link>
          {isAdmin && subRow && subRow.plan !== "comped" && (
            <Link href="/billing" className="text-sm font-medium text-slate-600 hover:text-brand-blue">
              Billing
            </Link>
          )}
          {isAdmin && (
            <Link
              href="/admin"
              className="text-sm font-medium text-slate-600 hover:text-brand-blue"
            >
              Admin
            </Link>
          )}
          {isPlatformAdmin && (
            <Link href="/platform" className="text-sm font-medium text-slate-600 hover:text-brand-blue">
              Platform
            </Link>
          )}
          <UserButton />
        </div>
      </header>
      <BillingBanner banner={banner} canManage={isAdmin} merge={mergeInvites[0] ?? null} />
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
