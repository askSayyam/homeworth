"use client";

/** Small, standard controls restyled in the Staked world: a segmented
 * choice, a stepper, a labelled slider and a switch (Radix underneath). */
import * as RSlider from "@radix-ui/react-slider";
import * as RSwitch from "@radix-ui/react-switch";
import { useId } from "react";

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <fieldset>
      <legend className="text-sm font-medium" id={id}>
        {label}
      </legend>
      <div role="radiogroup" aria-labelledby={id} className="mt-1.5 grid border border-line-strong bg-raised" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={`h-10 min-w-0 truncate px-1 text-sm transition-colors ${i ? "border-l border-line" : ""} ${
                on ? "bg-text font-semibold text-surface" : "text-text hover:bg-sunk"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}

export function Stepper({ label, value, min, max, step = 1, onChange, format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  const id = useId();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <div>
      <label id={id} className="text-sm font-medium">
        {label}
      </label>
      <div role="group" aria-labelledby={id} className="mt-1.5 grid h-11 grid-cols-[2.75rem_1fr_2.75rem] border border-line-strong bg-raised">
        <button type="button" onClick={() => set(value - step)} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`} className="text-lg hover:bg-sunk disabled:text-muted">
          −
        </button>
        <output aria-live="polite" className="num grid place-items-center border-x border-line text-base">
          {format ? format(value) : value}
        </output>
        <button type="button" onClick={() => set(value + step)} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`} className="text-lg hover:bg-sunk disabled:text-muted">
          +
        </button>
      </div>
    </div>
  );
}

export function Slider({ label, value, min, max, onChange, ends, describe }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; ends: [string, string]; describe: (v: number) => string }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label id={id} className="text-sm font-medium">
          {label}
        </label>
        <span className="num text-sm">
          {value}
          <span className="text-muted">/{max}</span>
        </span>
      </div>
      <RSlider.Root aria-labelledby={id} value={[value]} min={min} max={max} step={1} onValueChange={([v]) => onChange(v)} className="relative mt-3 flex h-6 touch-none select-none items-center">
        <RSlider.Track className="relative h-[3px] grow bg-concrete">
          <RSlider.Range className="absolute h-full bg-text" />
        </RSlider.Track>
        {/* tick marks like a scale rule */}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between">
          {Array.from({ length: max - min + 1 }, (_, i) => (
            <span key={i} className="h-2.5 w-px bg-line-strong" />
          ))}
        </span>
        <RSlider.Thumb aria-valuetext={describe(value)} className="block h-6 w-3 bg-flag shadow-[0_2px_6px_rgba(18,22,20,.3)] outline-none focus-visible:ring-2 focus-visible:ring-chalk focus-visible:ring-offset-2" />
      </RSlider.Root>
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>{ends[0]}</span>
        <span className="text-text">{describe(value)}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}

export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <RSwitch.Root id={id} checked={checked} onCheckedChange={onChange} className="relative h-7 w-12 shrink-0 border border-line-strong bg-sunk transition-colors data-[state=checked]:border-text data-[state=checked]:bg-text">
        <RSwitch.Thumb className="block h-5 w-5 translate-x-0.5 bg-raised shadow transition-transform duration-200 data-[state=checked]:translate-x-[1.45rem] data-[state=checked]:bg-flag" />
      </RSwitch.Root>
    </div>
  );
}
