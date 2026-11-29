import Link from "next/link";
import type { Banner } from "@/lib/billing-plan";
import type { PendingMerge } from "@/lib/merge-invites";

const TONES = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  warn: "border-amber-300 bg-amber-50 text-amber-900",
  danger: "border-red-300 bg-red-50 text-red-900",
} as const;

/** Strip under the header: trial / payment / read-only notices, and a club's invitation to merge. */
export function BillingBanner({ banner, canManage, merge }: { banner: Banner | null; canManage: boolean; merge: PendingMerge | null }) {
  if (!banner && !merge) return null;
  return (
    <div className="print:hidden">
      {banner && (
        <div className={`border-b px-4 py-2 text-sm sm:px-6 ${TONES[banner.tone]}`} role="status">
          {banner.text}{" "}
          {banner.cta && canManage && (
            <Link href="/billing" className="font-semibold underline">
              {banner.cta === "renew" ? "Renew now" : "Billing"}
            </Link>
          )}
          {banner.cta && !canManage && <span>Ask your club admin.</span>}
        </div>
      )}
      {merge && (
        <div className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900 sm:px-6" role="status">
          <strong>{merge.clubName}</strong> invited you to move your team into their club.{" "}
          <Link href={`/billing/merge/${merge.id}`} className="font-semibold underline">
            Review
          </Link>
        </div>
      )}
    </div>
  );
}
