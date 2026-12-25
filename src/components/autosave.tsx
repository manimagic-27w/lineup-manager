"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SaveStatus } from "@/components/save-status-indicator";
import { cn } from "@/lib/utils";

/**
 * Autosave building blocks for forms that used to sit behind a Save button.
 *
 * - AutosaveProvider + SaveBadge: one badge for the page ("All changes saved" / "Saving…" /
 *   "1 change not saved"), fed by every autosaving field below it.
 * - useAutosaveField: runs a save, tracks Saving / Saved / error for one field, offers Retry.
 * - AutosaveInput / AutosaveTextarea / AutosaveSelect / AutosaveCheckbox: ready-made fields.
 */

export type SaveResult = { ok: true } | { ok: false; error: string };

type Ctx = {
  statuses: Record<string, SaveStatus>;
  setStatus: (key: string, status: SaveStatus) => void;
};

const AutosaveContext = createContext<Ctx | null>(null);

export function AutosaveProvider({ children }: { children: React.ReactNode }) {
  const [statuses, setStatuses] = useState<Record<string, SaveStatus>>({});
  const setStatus = useCallback((key: string, status: SaveStatus) => {
    setStatuses((prev) => (prev[key] === status ? prev : { ...prev, [key]: status }));
  }, []);
  const value = useMemo(() => ({ statuses, setStatus }), [statuses, setStatus]);

  const unsettled = Object.values(statuses).some((s) => s === "saving" || s === "error");
  useEffect(() => {
    if (!unsettled) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsettled]);

  return <AutosaveContext.Provider value={value}>{children}</AutosaveContext.Provider>;
}

/** The page-level badge. Always says what is true right now, in words as well as colour. */
export function SaveBadge({ className }: { className?: string }) {
  const ctx = useContext(AutosaveContext);
  const values = Object.values(ctx?.statuses ?? {});
  const errors = values.filter((s) => s === "error").length;
  const saving = values.some((s) => s === "saving");
  const everSaved = values.some((s) => s === "saved");

  let tone = "bg-slate-100 text-slate-700";
  let text = "Changes save automatically";
  if (errors > 0) {
    tone = "bg-red-100 text-red-800";
    text = errors === 1 ? "1 change not saved" : `${errors} changes not saved`;
  } else if (saving) {
    tone = "bg-slate-100 text-slate-700";
    text = "Saving…";
  } else if (everSaved) {
    tone = "bg-emerald-100 text-emerald-800";
    text = "✓ All changes saved";
  }
  return (
    <span role="status" aria-live="polite" className={cn("inline-block rounded-full px-3 py-1 text-xs font-medium", tone, className)}>
      {text}
    </span>
  );
}

/** Tracks one field's save. `save(value)` resolves true when the save worked. */
export function useAutosaveField<T>(key: string, saveFn: (value: T) => Promise<SaveResult>) {
  const ctx = useContext(AutosaveContext);
  const setCtxStatus = ctx?.setStatus;
  const [status, setLocal] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const lastValue = useRef<T | undefined>(undefined);
  const hasValue = useRef(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(saveFn);
  useEffect(() => {
    saveRef.current = saveFn;
  });
  useEffect(() => {
    const timer = resetTimer;
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const set = useCallback(
    (next: SaveStatus, message: string | null = null) => {
      setLocal(next);
      setError(message);
      setCtxStatus?.(key, next);
    },
    [key, setCtxStatus],
  );

  const save = useCallback(
    async (value: T): Promise<boolean> => {
      const id = ++seq.current;
      lastValue.current = value;
      hasValue.current = true;
      if (resetTimer.current) clearTimeout(resetTimer.current);
      set("saving");
      let result: SaveResult;
      try {
        result = await saveRef.current(value);
      } catch {
        result = { ok: false, error: "Couldn't save. Check your connection and try again." };
      }
      if (id !== seq.current) return result.ok; // a newer save has taken over
      if (result.ok) {
        set("saved");
        resetTimer.current = setTimeout(() => set("idle"), 3500);
      } else {
        set("error", result.error);
      }
      return result.ok;
    },
    [set],
  );

  const retry = useCallback(() => {
    if (hasValue.current) void save(lastValue.current as T);
  }, [save]);

  const clear = useCallback(() => set("idle"), [set]);
  const fail = useCallback((message: string) => set("error", message), [set]);

  return { status, error, save, retry, clear, fail };
}

/** The line under a field: Saving…, ✓ Saved, or the error with a Retry button. */
export function FieldStatus({
  status,
  error,
  onRetry,
  className,
}: {
  status: SaveStatus;
  error: string | null;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <span className={cn("block min-h-4 text-xs", className)} aria-live="polite">
      {status === "saving" && <span className="text-slate-600">Saving…</span>}
      {status === "saved" && <span className="font-medium text-emerald-700">✓ Saved</span>}
      {status === "error" && (
        <span className="font-medium text-red-700">
          {error ?? "Couldn't save."}
          {onRetry && (
            <>
              {" "}
              <button type="button" onClick={onRetry} className="underline hover:text-red-900">
                Retry
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
}

/** Shared by the text-like fields: save on pause, on leaving the field, or at once (dates). */
function useTextAutosave(
  fieldKey: string,
  initial: string,
  onSave: (value: string) => Promise<SaveResult>,
  opts: { delay: number; immediate?: boolean; required?: boolean },
) {
  const field = useAutosaveField<string>(fieldKey, onSave);
  const [value, setValue] = useState(initial);
  const good = useRef(initial);
  const attempted = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current) clearTimeout(t.current);
    };
  }, []);

  const { save, fail, clear } = field;
  const commit = useCallback(
    async (next: string) => {
      if (next === attempted.current) return;
      if (opts.required && !next.trim()) {
        fail("Can't be empty.");
        return;
      }
      attempted.current = next;
      const ok = await save(next);
      if (ok) good.current = next;
      else if (attempted.current === next) attempted.current = good.current;
    },
    [fail, opts.required, save],
  );

  function onChange(next: string) {
    setValue(next);
    if (timer.current) clearTimeout(timer.current);
    if (next === attempted.current) {
      clear();
      return;
    }
    if (opts.immediate) void commit(next);
    else timer.current = setTimeout(() => void commit(next), opts.delay);
  }
  function onBlur() {
    if (timer.current) clearTimeout(timer.current);
    void commit(value);
  }
  return { value, onChange, onBlur, field };
}

const INPUT_CLASS = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export function AutosaveInput({
  fieldKey,
  label,
  defaultValue,
  onSave,
  type = "text",
  placeholder,
  required,
  maxLength,
  className,
}: {
  fieldKey: string;
  label: string;
  defaultValue: string;
  onSave: (value: string) => Promise<SaveResult>;
  type?: "text" | "date";
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  className?: string;
}) {
  const { value, onChange, onBlur, field } = useTextAutosave(fieldKey, defaultValue, onSave, {
    delay: 900,
    immediate: type === "date",
    required,
  });
  const id = `af-${fieldKey}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-slate-600">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className={cn(INPUT_CLASS, className)}
      />
      <FieldStatus status={field.status} error={field.error} onRetry={field.retry} />
    </div>
  );
}

export function AutosaveTextarea({
  fieldKey,
  label,
  defaultValue,
  onSave,
  placeholder,
  rows = 3,
  maxLength,
}: {
  fieldKey: string;
  label: string;
  defaultValue: string;
  onSave: (value: string) => Promise<SaveResult>;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
}) {
  const { value, onChange, onBlur, field } = useTextAutosave(fieldKey, defaultValue, onSave, { delay: 1200 });
  const id = `af-${fieldKey}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
      <FieldStatus status={field.status} error={field.error} onRetry={field.retry} className="mt-1" />
    </div>
  );
}

export function AutosaveSelect({
  fieldKey,
  label,
  defaultValue,
  options,
  onSave,
}: {
  fieldKey: string;
  label: string;
  defaultValue: string;
  options: { value: string; label: string }[];
  onSave: (value: string) => Promise<SaveResult>;
}) {
  const field = useAutosaveField<string>(fieldKey, onSave);
  const [value, setValue] = useState(defaultValue);
  const good = useRef(defaultValue);
  const id = `af-${fieldKey}`;
  const { save } = field;
  async function change(next: string) {
    setValue(next);
    const ok = await save(next);
    if (ok) good.current = next;
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-slate-600">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => void change(e.target.value)} className={INPUT_CLASS}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldStatus status={field.status} error={field.error} onRetry={field.retry} />
    </div>
  );
}
