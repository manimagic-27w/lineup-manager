"use client";

import { useEffect, useRef, useState } from "react";
import { saveGameDetails, saveGameResult } from "@/actions/games";
import { AutosaveInput, AutosaveSelect, AutosaveTextarea, FieldStatus, useAutosaveField } from "@/components/autosave";
import { GameFormatSelect } from "@/components/game-format-select";

type Option = { id: string; name: string };

/** The game's details (date, opponent, season, tournament, film links). Each field saves itself. */
export function GameDetailsFields({
  teamId,
  gameId,
  game,
  seasons,
  tournaments,
  fieldFormatLabel,
}: {
  teamId: string;
  gameId: string;
  game: { date: string; opponent: string | null; seasonId: string | null; tournamentId: string | null; format: string; filmUrl: string | null; filmUrl2: string | null };
  seasons: Option[];
  tournaments: Option[];
  fieldFormatLabel: string;
}) {
  const patch = (p: Record<string, string>) => saveGameDetails({ teamId, gameId, patch: p });
  return (
    <div className="flex flex-1 flex-wrap items-start gap-3">
      <AutosaveInput fieldKey="date" label="Date" type="date" required defaultValue={game.date} onSave={(v) => patch({ date: v })} />
      <AutosaveInput fieldKey="opponent" label="Opponent" defaultValue={game.opponent ?? ""} maxLength={120} onSave={(v) => patch({ opponent: v })} />
      {seasons.length > 0 && (
        <AutosaveSelect
          fieldKey="season"
          label="Season"
          defaultValue={game.seasonId ?? ""}
          options={[{ value: "", label: "No season" }, ...seasons.map((s) => ({ value: s.id, label: s.name }))]}
          onSave={(v) => patch({ seasonId: v })}
        />
      )}
      {tournaments.length > 0 && (
        <AutosaveSelect
          fieldKey="tournament"
          label="Tournament"
          defaultValue={game.tournamentId ?? ""}
          options={[{ value: "", label: "No tournament" }, ...tournaments.map((t) => ({ value: t.id, label: t.name }))]}
          onSave={(v) => patch({ tournamentId: v })}
        />
      )}
      <GameFormatSelect teamId={teamId} gameId={gameId} initialFormat={game.format} fieldLabel={fieldFormatLabel} />
      <AutosaveInput fieldKey="film1" label="Game film link" placeholder="https://…" maxLength={500} className="w-48" defaultValue={game.filmUrl ?? ""} onSave={(v) => patch({ filmUrl: v })} />
      <AutosaveInput fieldKey="film2" label="Film link 2 (if split)" placeholder="https://…" maxLength={500} className="w-48" defaultValue={game.filmUrl2 ?? ""} onSave={(v) => patch({ filmUrl2: v })} />
    </div>
  );
}

/** Final score and the Friendly flag. Saves once both scores are filled in (or both are blank). */
export function GameScoreFields({
  teamId,
  gameId,
  ourScore,
  opponentScore,
  isFriendly,
  opponentName,
}: {
  teamId: string;
  gameId: string;
  ourScore: number | null;
  opponentScore: number | null;
  isFriendly: boolean;
  opponentName: string | null;
}) {
  const [our, setOur] = useState(ourScore === null ? "" : String(ourScore));
  const [opp, setOpp] = useState(opponentScore === null ? "" : String(opponentScore));
  const [friendly, setFriendly] = useState(isFriendly);
  const [hint, setHint] = useState(false);
  const field = useAutosaveField<{ our: string; opp: string; friendly: boolean }>("score", (v) =>
    saveGameResult({ teamId, gameId, ourScore: v.our, opponentScore: v.opp, isFriendly: v.friendly }),
  );
  const { save, clear } = field;
  const saved = useRef({ our, opp, friendly });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current) clearTimeout(t.current);
    };
  }, []);

  function queue(next: { our: string; opp: string; friendly: boolean }, immediate: boolean) {
    if (timer.current) clearTimeout(timer.current);
    const unchanged = next.our === saved.current.our && next.opp === saved.current.opp && next.friendly === saved.current.friendly;
    if (unchanged) {
      setHint(false);
      clear();
      return;
    }
    const oneBlank = (next.our === "") !== (next.opp === "");
    setHint(oneBlank);
    if (oneBlank) return;
    const run = async () => {
      if (await save(next)) saved.current = next;
    };
    if (immediate) void run();
    else timer.current = setTimeout(() => void run(), 900);
  }

  const oppLabel = opponentName ? `${opponentName} score` : "Opponent score";
  const inputClass = "w-20 rounded-md border border-slate-300 px-2 py-1.5 text-sm";
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="our-score" className="text-xs font-medium text-slate-600">
          Our score
        </label>
        <input
          id="our-score"
          type="number"
          min={0}
          max={999}
          inputMode="numeric"
          value={our}
          onChange={(e) => {
            setOur(e.target.value);
            queue({ our: e.target.value, opp, friendly }, false);
          }}
          onBlur={() => queue({ our, opp, friendly }, true)}
          className={inputClass}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="opp-score" className="text-xs font-medium text-slate-600">
          {oppLabel}
        </label>
        <input
          id="opp-score"
          type="number"
          min={0}
          max={999}
          inputMode="numeric"
          value={opp}
          onChange={(e) => {
            setOpp(e.target.value);
            queue({ our, opp: e.target.value, friendly }, false);
          }}
          onBlur={() => queue({ our, opp, friendly }, true)}
          className={inputClass}
        />
      </div>
      <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={friendly}
          onChange={(e) => {
            setFriendly(e.target.checked);
            queue({ our, opp, friendly: e.target.checked }, true);
          }}
          className="h-4 w-4"
        />
        Friendly (doesn&rsquo;t count toward record)
      </label>
      <div className="basis-full">
        {hint && field.status === "idle" ? (
          <span className="text-xs text-slate-600">Enter both scores to save, or clear both.</span>
        ) : (
          <FieldStatus status={field.status} error={field.error} onRetry={field.retry} />
        )}
      </div>
    </div>
  );
}

/** Game-day notes. Saves a moment after you stop typing. */
export function GameNotesField({ teamId, gameId, notes }: { teamId: string; gameId: string; notes: string }) {
  return (
    <AutosaveTextarea
      fieldKey="notes"
      label="Notes"
      defaultValue={notes}
      rows={3}
      maxLength={1000}
      placeholder="Reminders for game day - subs every quarter, watch their fast break, etc. Shows up on the printed lineup sheet too."
      onSave={(v) => saveGameDetails({ teamId, gameId, patch: { notes: v } })}
    />
  );
}
