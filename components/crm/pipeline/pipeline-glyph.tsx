import type { CSSProperties } from "react";
const paths = {
  focus: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  privacy:
    "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  search: "M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  add: "M12 5v14M5 12h14",
  tune: "M4 7h16M4 17h16M8 4v6M16 14v6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  board: "M3 4h18v16H3zM9 4v16M15 4v16",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  grip: "M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01",
  chevron: "M6 9l6 6 6-6",
  arrow: "M5 12h14M14 7l5 5-5 5",
  close: "M6 6l12 12M6 18 18 6",
  home: "M3 11 12 3l9 8M5 10v11h14V10M9 21v-7h6v7",
  calendar: "M4 5h16v16H4zM8 2v6M16 2v6M4 11h16",
  task: "M9 6h11M9 12h11M9 18h11M3 6l1 1 2-3M3 12l1 1 2-3M3 18l1 1 2-3",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  call: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z",
  note: "M4 3h16v18H4zM8 7h8M8 11h8M8 15h5",
  filter: "M3 4h18l-7 8v7l-4 2v-9z",
  check: "M5 12l4 4L19 6",
  briefcase: "M3 7h18v14H3zM8 7V3h8v4M3 12h18M10 12v3h4v-3",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9M12 6v2M12 16v2",
  save: "M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7",
  info: "M12 11v6M12 7h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
};
export function PipelineGlyph({
  name,
  style,
}: {
  name: keyof typeof paths;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
