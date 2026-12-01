// A small document below-right of the dot, clear of status rings and the unknown marker.
export function NoteBadge({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g
      className="note-badge"
      transform={`translate(${cx + r * 1.6} ${cy + r * 1.4}) scale(${r})`}
      aria-label="Has note"
    >
      <rect
        x="0"
        y="0"
        width="1.25"
        height="1.5"
        rx="0.15"
        fill="#fff"
        stroke="#334155"
        strokeWidth="0.16"
      />
      <path
        d="M0.3 0.5H0.95M0.3 0.85H0.95M0.3 1.2H0.7"
        fill="none"
        stroke="#334155"
        strokeWidth="0.14"
      />
    </g>
  );
}
