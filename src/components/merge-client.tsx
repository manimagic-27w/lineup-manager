"use client";

import { useState } from "react";
import { useOrganizationList } from "@clerk/nextjs";
import { mergeIntoClub } from "@/actions/billing";

/** Confirms the move, accepts the club's invitation if needed, runs it, and switches into the club. */
export function MergeClient({ inviteId, clubName, teamNames }: { inviteId: string; clubName: string; teamNames: string[] }) {
  const { isLoaded, setActive, userInvitations } = useOrganizationList({ userInvitations: { infinite: true } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setError("");
    setBusy(true);
    try {
      let res = await mergeIntoClub(inviteId);
      if (!res.ok && res.needsAccept) {
        // Join the club first (the invitation email), then try again.
        await userInvitations?.revalidate?.();
        const pending = userInvitations?.data?.find((i) => i.publicOrganizationData.name === clubName);
        if (!pending) {
          setError("Open the invitation email from the club and accept it, then come back to this page.");
          setBusy(false);
          return;
        }
        await pending.accept();
        res = await mergeIntoClub(inviteId);
      }
      if (!res.ok) {
        setError(res.error);
        setBusy(false);
        return;
      }
      await setActive?.({ organization: res.clubOrgId });
      window.location.href = "/";
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <p>
          <strong>{clubName}</strong> invited you to join their club. This moves {teamNames.length === 1 ? "your team" : "your teams"} into the club:
        </p>
        <ul className="list-disc pl-5 font-medium text-slate-900">
          {teamNames.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <p>
          Players, lineups, games, stats and everything else go with {teamNames.length === 1 ? "it" : "them"}. You stay a coach of {teamNames.length === 1 ? "it" : "them"}, and the club admin can see and manage {teamNames.length === 1 ? "it" : "them"} too.
        </p>
        <p>Your own individual plan is canceled, and the unused part of what you paid is refunded to your card.</p>
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="button" onClick={run} disabled={busy || !isLoaded} className="w-full rounded-md bg-brand-orange px-4 py-3 text-base font-semibold text-white hover:bg-brand-orange-light disabled:opacity-60">
        {busy ? "Moving…" : `Move into ${clubName}`}
      </button>
    </div>
  );
}
