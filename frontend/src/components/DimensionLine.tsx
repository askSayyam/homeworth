/**
 * Architectural dimension line: a hairline between two points with 45° slash
 * ticks at each end and a label set on the line. Works in any SVG whose
 * coordinates are pixels. `pathLength` is normalised to 1 so GSAP can draw it
 * by animating stroke-dashoffset from 1 to 0.
 */
import type { SVGProps } from "react";

type P = { x: number; y: number };

type Props = {
  a: P;
  b: P;
  label?: string;
  sub?: string;
  color?: string;
  labelSide?: "above" | "below";
  tick?: number;
  /** label font size in px; the sub-label is 2 px smaller */
  size?: number;
} & Omit<SVGProps<SVGGElement>, "children">;

export function DimensionLine({ a, b, label, sub, color = "currentColor", labelSide = "above", tick = 7, size = 13, ...rest }: Props) {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const deg = (ang * 180) / Math.PI;
  const upright = deg > 90 || deg < -90 ? deg + 180 : deg;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const nx = Math.cos(ang - Math.PI / 4) * tick;
  const ny = Math.sin(ang - Math.PI / 4) * tick;
  const off = labelSide === "above" ? -10 : 18;
  return (
    <g stroke={color} fill="none" {...rest}>
      <line data-draw x1={a.x} y1={a.y} x2={b.x} y2={b.y} pathLength={1} strokeWidth={1.25} />
      <line data-draw x1={a.x - nx} y1={a.y - ny} x2={a.x + nx} y2={a.y + ny} pathLength={1} strokeWidth={1.75} />
      <line data-draw x1={b.x - nx} y1={b.y - ny} x2={b.x + nx} y2={b.y + ny} pathLength={1} strokeWidth={1.75} />
      {label && (
        <g transform={`translate(${mid.x} ${mid.y}) rotate(${upright})`} stroke="none">
          <text data-label y={off} textAnchor="middle" fill={color} className="num" fontSize={size} fontWeight={500}>
            {label}
          </text>
          {sub && (
            <text data-label y={off + (labelSide === "above" ? -(size + 3) : size + 3)} textAnchor="middle" fill={color} opacity={0.7} fontSize={size - 2} style={{ fontFamily: "var(--font-sans)" }}>
              {sub}
            </text>
          )}
        </g>
      )}
    </g>
  );
}
