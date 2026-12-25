"use client";

import { useState } from "react";
import { setGameFormat } from "@/actions/games";
import { FieldStatus, useAutosaveField } from "@/components/autosave";

/**
 * The Format dropdown on the game page. Picking an option saves right away, shows Saving / Saved
 * under the field (and in the page badge), and goes back to the old choice if the save fails.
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
  const field = useAutosaveField<string>("format", async (next) => {
    try {
      await setGameFormat(teamId, gameId, next);
      return { ok: true };
    } catch {
      return { ok: false, error: "Couldn't save the format - try again." };
    }
  });
  const { save } = field;

  async function change(next: string) {
    const previous = format;
    setFormat(next);
    const ok = await save(next);
    if (!ok) setFormat(previous);
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="game-format" className="text-xs font-medium text-slate-600">
        Format
      </label>
      <select
        id="game-format"
        value={format}
        onChange={(e) => void change(e.target.value)}
        className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
      >
        <option value="field">{fieldLabel}</option>
        <option value="sevens">Sevens (8 a side)</option>
        <option value="sixes">Sixes (6 a side)</option>
      </select>
      <FieldStatus status={field.status} error={field.error} />
    </div>
  );
}
