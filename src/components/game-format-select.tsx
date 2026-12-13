"use client";

import { useState, useTransition } from "react";
import { setGameFormat } from "@/actions/games";

/**
 * The Format dropdown on the game page. Picking an option saves right away (like the Subs switch
 * and availability) and goes back if the save fails. It also keeps a hidden "format" field in step
 * so the rest of the details form still submits the current format when you press Save.
 */
export function GameFormatSelect({
  teamId,
  gameId,
  initialFormat,
  fieldLabel,
}: {
  teamId: string;
  gameId: string;
  initialFormat: string;
  fieldLabel: string;
}) {
  const [format, setFormat] = useState(initialFormat);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    const previous = format;
    setFormat(next);
    setError(false);
    startTransition(async () => {
      try {
        await setGameFormat(teamId, gameId, next);
      } catch {
        setFormat(previous);
        setError(true);
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="game-format" className="text-xs font-medium text-slate-600">
        Format
      </label>
      <input type="hidden" name="format" value={format} />
      <select
        id="game-format"
        value={format}
        onChange={(e) => change(e.target.value)}
        disabled={pending}
        className="rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-70"
      >
        <option value="field">{fieldLabel}</option>
        <option value="sevens">Sevens (8 a side)</option>
        <option value="sixes">Sixes (6 a side)</option>
      </select>
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
      {error && <span className="text-xs text-red-600">Couldn&apos;t save - try again.</span>}
    </div>
  );
}
