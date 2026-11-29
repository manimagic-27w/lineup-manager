"use client";

import { useState } from "react";
import { useOrganizationList } from "@clerk/nextjs";
import { startAccount } from "@/actions/billing";
import { PLANS, TRIAL_DAYS, formatPrice, type PaidPlan } from "@/lib/billing-plan";

/** Sign-up screen for a new coach: pick individual or club, name the first team, then on to payment. */
export function StartAccountClient({ initialPlan }: { initialPlan: PaidPlan }) {
  const { setActive } = useOrganizationList();
  const [plan, setPlan] = useState<PaidPlan>(initialPlan);
  const [clubName, setClubName] = useState("");
  const [teamName, setTeamName] = useState("");
  const [gender, setGender] = useState<"girls" | "boys">("girls");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await startAccount({ plan, clubName, teamName, gender });
      if (!res.ok) {
        setError(res.error);
        setBusy(false);
        return;
      }
      // Make the new account the active one before leaving for Stripe, so coming back lands in it.
      await setActive?.({ organization: res.orgId });
      window.location.href = res.next;
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  const field = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <form onSubmit={submit} className="w-full max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Start your account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Try it free for {TRIAL_DAYS} days. A card is needed to start; you aren&apos;t charged until the trial ends, and you can cancel any time before.
        </p>
      </div>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">Plan</legend>
        {(["individual", "club"] as const).map((key) => (
          <label
            key={key}
            className={`cursor-pointer rounded-lg border p-4 ${plan === key ? "border-brand-orange bg-orange-50 ring-1 ring-brand-orange" : "border-slate-200 bg-white"}`}
          >
            <input type="radio" name="plan" value={key} checked={plan === key} onChange={() => setPlan(key)} className="sr-only" />
            <span className="block text-sm font-semibold text-slate-900">{PLANS[key].label}</span>
            <span className="mt-1 block text-lg font-semibold text-slate-900">
              {formatPrice(PLANS[key].priceCents)}
              <span className="text-sm font-normal text-slate-500"> / year</span>
            </span>
            <span className="mt-1 block text-xs text-slate-600">
              {key === "individual" ? "For a coach with one team. You can move into a club later." : `For a club: up to ${PLANS.club.teamLimit} teams, with as many coaches as you like.`}
            </span>
          </label>
        ))}
      </fieldset>

      {plan === "club" && (
        <div className="space-y-1">
          <label htmlFor="club-name" className="block text-sm font-medium text-slate-700">
            Club name
          </label>
          <input id="club-name" required value={clubName} onChange={(e) => setClubName(e.target.value)} maxLength={120} className={field} />
        </div>
      )}
      <div className="space-y-1">
        <label htmlFor="team-name" className="block text-sm font-medium text-slate-700">
          {plan === "club" ? "Your first team" : "Your team's name"}
        </label>
        <input id="team-name" required value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={120} placeholder="e.g. 2032 Blue" className={field} />
        {plan === "club" && <p className="text-xs text-slate-500">You can add the rest of your teams (up to {PLANS.club.teamLimit}) and invite coaches after you sign up.</p>}
      </div>
      <fieldset className="space-y-1">
        <legend className="block text-sm font-medium text-slate-700">{plan === "club" ? "Is your club girls or boys lacrosse?" : "Girls or boys lacrosse?"}</legend>
        <div className="flex gap-4 text-sm text-slate-800">
          {(["girls", "boys"] as const).map((g) => (
            <label key={g} className="flex items-center gap-2">
              <input type="radio" name="gender" value={g} checked={gender === g} onChange={() => setGender(g)} />
              {g === "girls" ? "Girls" : "Boys"}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">This sets the starting lineup positions for your games. You can change it later.</p>
      </fieldset>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-md bg-brand-orange px-4 py-3 text-base font-semibold text-white hover:bg-brand-orange-light disabled:opacity-60">
        {busy ? "One moment…" : "Continue to payment"}
      </button>
      <p className="text-center text-xs text-slate-500">
        {formatPrice(PLANS[plan].priceCents)} per year after your {TRIAL_DAYS}-day free trial. Payments are handled securely by Stripe.
      </p>
    </form>
  );
}
