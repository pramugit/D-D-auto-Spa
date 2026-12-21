/**
 * A time entered as hours + minutes. The value is still total minutes as a
 * string ("" = not set), so callers and the API are unchanged:
 * "90" shows as 1 h 30 min. A total of 0 counts as "not set".
 */
export function DurationInput({
  value,
  onChange,
  placeholderMinutes,
  disabled,
  required,
  compact,
  label,
}: {
  value: string;
  onChange: (minutes: string) => void;
  /** Shown greyed out when empty, e.g. the default the blank falls back to. */
  placeholderMinutes?: number;
  disabled?: boolean;
  required?: boolean;
  /** Smaller boxes, for table cells. */
  compact?: boolean;
  /** Used for the inputs' accessible names. */
  label?: string;
}) {
  const total = value === "" ? null : Number(value);
  const h = total == null ? "" : String(Math.floor(total / 60));
  const m = total == null ? "" : String(total % 60);

  function update(nextH: string, nextM: string) {
    const hours = Number(nextH || 0);
    const mins = Math.min(59, Number(nextM || 0));
    const sum = hours * 60 + mins;
    onChange(nextH === "" && nextM === "" ? "" : sum === 0 ? "" : String(sum));
  }

  const ph = placeholderMinutes != null ? { h: String(Math.floor(placeholderMinutes / 60)), m: String(placeholderMinutes % 60) } : null;
  const box = `${compact ? "w-14 px-2 py-1.5" : "w-20 px-3 py-2"} rounded-md border border-neutral-700 text-sm disabled:opacity-40`;
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        min={0}
        step="1"
        value={h}
        disabled={disabled}
        required={required && value === ""}
        placeholder={ph?.h ?? "0"}
        onChange={(e) => update(e.target.value, m)}
        aria-label={`${label ?? "Time"} — hours`}
        className={box}
      />
      <span className="text-xs text-neutral-500">h</span>
      <input
        type="number"
        min={0}
        max={59}
        step="1"
        value={m}
        disabled={disabled}
        placeholder={ph?.m ?? "0"}
        onChange={(e) => update(h, e.target.value)}
        aria-label={`${label ?? "Time"} — minutes`}
        className={box}
      />
      <span className="text-xs text-neutral-500">min</span>
    </div>
  );
}
