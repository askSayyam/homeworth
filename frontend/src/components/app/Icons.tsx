/** Authored 20px line icons, one stroke weight. */
type P = { className?: string };
const base = { width: 20, height: 20, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: 1.6, "aria-hidden": true } as const;

export const IconMap = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M2.5 5l5-2 5 2 5-2v12l-5 2-5-2-5 2z M7.5 3v12 M12.5 5v12" />
  </svg>
);
export const IconChart = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M3 17h14 M5 14l3.5-4 3 2.5L16 6" />
    <path d="M13 6h3v3" />
  </svg>
);
export const IconLedger = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M4 3h12v14H4z M7 7h6 M7 10h6 M7 13h4" />
  </svg>
);
export const IconShield = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M10 2.5l6 2.2v5c0 3.6-2.6 6.4-6 7.8-3.4-1.4-6-4.2-6-7.8v-5z M7.5 10l1.8 1.8 3.4-3.6" />
  </svg>
);
export const IconOut = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M8 4H4v12h4 M12 6l4 4-4 4 M16 10H8" />
  </svg>
);
export const IconBookmark = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M5.5 3h9v14l-4.5-3.2L5.5 17z" />
  </svg>
);
export const IconTrash = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M4 6h12 M8 6V4h4v2 M6 6l.8 10.5h6.4L14 6" />
  </svg>
);
export const IconEdit = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M12.5 4l3.5 3.5L8 15.5H4.5V12z" />
  </svg>
);
export const IconRefresh = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M15.5 8A6 6 0 1 0 16 11 M16 4v4h-4" />
  </svg>
);
export const IconSearch = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="9" cy="9" r="5" />
    <path d="M13 13l4 4" />
  </svg>
);
