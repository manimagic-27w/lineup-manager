"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteShotPhoto } from "@/actions/shot-charts";
import { SIDE_LABELS } from "@/lib/shot-chart";
import type { ShotGameInfo, ShotPhotoInfo } from "@/lib/shot-chart-data";
import { formatDate } from "@/lib/utils";

const MAX_EDGE = 1600;

/** Shrinks a phone photo to a JPEG no wider than MAX_EDGE, so it uploads fast and stays small. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't resize the picture.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  for (const q of [0.82, 0.7, 0.55]) {
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", q));
    if (blob && blob.size <= 1_400_000) return blob;
  }
  throw new Error("That picture is still too large. Try a smaller one.");
}

/** Pen-and-paper shot charts: attach a photo to a game, see them, delete them. Coaches only. */
export function ShotPhotos({
  teamId,
  games,
  photos,
  gameId,
  gameLabel,
}: {
  teamId: string;
  games: ShotGameInfo[];
  photos: ShotPhotoInfo[];
  gameId: string;
  gameLabel: Map<string, string>;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadGame, setUploadGame] = useState(gameId === "all" ? (games[0]?.id ?? "") : gameId);
  const [side, setSide] = useState<"us" | "them">("us");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const shown = photos.filter((p) => gameId === "all" || p.gameId === gameId);
  const gameValue = games.some((g) => g.id === uploadGame) ? uploadGame : (games[0]?.id ?? "");

  async function upload(file: File) {
    setError("");
    if (!gameValue) return setError("Add a game first.");
    setBusy(true);
    try {
      const blob = await shrink(file);
      const form = new FormData();
      form.set("gameId", gameValue);
      form.set("side", side);
      form.set("note", note);
      form.set("file", new File([blob], "chart.jpg", { type: "image/jpeg" }));
      const res = await fetch(`/api/teams/${teamId}/shot-photos`, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "The upload didn't work.");
      setNote("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The upload didn't work.");
    } finally {
      setBusy(false);
    }
  }

  function remove(id: string) {
    if (!window.confirm("Delete this photo?")) return;
    startTransition(async () => {
      const res = await deleteShotPhoto(teamId, id);
      if (!res.ok) setError(res.error ?? "Couldn't delete it.");
      else router.refresh();
    });
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-base font-semibold text-slate-900">Paper charts</h3>
      <p className="mt-1 text-sm text-slate-600">
        Did the chart on paper? Take a picture and attach it to the game. Only coaches on this team can see the photos. They stay beside the chart but don&apos;t add dots to it.
      </p>

      {games.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Add a game first, then you can attach a photo to it.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Game
            <select value={gameValue} onChange={(e) => setUploadGame(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {gameLabel.get(g.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Whose shots
            <select value={side} onChange={(e) => setSide(e.target.value as "us" | "them")} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
              <option value="us">{SIDE_LABELS.us.title}</option>
              <option value="them">{SIDE_LABELS.them.title}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Note (optional)
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="First half" className="w-44 rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Photo
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
              }}
              className="w-56 text-sm"
            />
          </label>
          {busy && <span className="text-sm text-slate-500">Uploading…</span>}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      {shown.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {shown.map((p) => (
            <li key={p.id} className="space-y-1 rounded-md border border-slate-200 p-2">
              <button type="button" onClick={() => setOpen(p.id)} className="block w-full" aria-label="Open photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/teams/${teamId}/shot-photos/${p.id}`} alt={`Paper shot chart, ${gameLabel.get(p.gameId) ?? ""}`} className="h-32 w-full rounded object-cover" loading="lazy" />
              </button>
              <p className="text-xs font-medium text-slate-800">{gameLabel.get(p.gameId) ?? formatDate(p.createdAt.slice(0, 10))}</p>
              <p className="text-xs text-slate-500">
                {p.side === "them" ? SIDE_LABELS.them.short : SIDE_LABELS.us.short}
                {p.note ? ` - ${p.note}` : ""}
              </p>
              <button type="button" onClick={() => remove(p.id)} className="text-xs font-medium text-red-600 hover:underline">
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/teams/${teamId}/shot-photos/${open}`} alt="Paper shot chart" className="max-h-full max-w-full rounded bg-white" />
        </div>
      )}
    </section>
  );
}
