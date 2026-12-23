import { useId } from "react";
import type { CircleAvatar, CircleMember } from "@nevidimka/db";

export const avatars = { owl: "Сова", cat: "Кот", fox: "Лис" };

function Animal({ kind }: { kind: CircleAvatar }) {
  const fur = { owl: "#ae8966", cat: "#7595a3", fox: "#d27f4e" }[kind];
  const pale = "#f4d9a6";
  return <g stroke="#1b2027" strokeWidth="1.4" strokeLinejoin="round">
    {kind !== "owl" && <path fill={fur} d="M27 40Q42 39 36 28Q36 24 40 25Q52 44 27 45Z" />}
    <path fill={fur} d="M8 43Q7 15 22 14Q37 15 36 43Z" />
    <ellipse cx="22" cy="35" rx="8" ry="8" fill={pale} stroke="none" />
    <path fill={fur} d={kind === "owl"
      ? "M6 5L14 10Q22 6 30 10L38 5L36 16Q42 31 22 32Q2 31 8 16Z"
      : "M5 18L7 3L16 10Q22 8 28 10L37 3L39 18Q39 29 22 32Q5 29 5 18Z"} />
    {kind === "owl" ? <g fill={pale}>
      <circle cx="15" cy="19" r="8" /><circle cx="29" cy="19" r="8" />
      <path d="M19 24H25L22 28Z" fill="#dda34e" />
    </g> : <g stroke="none" fill={pale}>
      <path d="M6 21Q15 19 22 24Q29 19 38 21Q35 29 22 31Q9 29 6 21" />
      <path d="M19 24H25L22 27Z" fill="#1b2027" />
      <path d="M9 9L14 13L9 15ZM35 9L30 13L35 15Z" />
    </g>}
    {[15,29].map(x => <g key={x}>
      <circle cx={x} cy="19" r="2.7" fill="#1b2027" />
      <circle cx={x + 1} cy="18" r=".9" stroke="none" fill="white" />
      <ellipse cx={x} cy="43" rx="4" ry="2" fill={pale} />
    </g>)}
  </g>;
}

export function Avatar({ kind }: { kind: CircleAvatar }) {
  return <svg width="48" height="48" viewBox="0 0 48 48" role="img" aria-label={avatars[kind]}>
    <Animal kind={kind} />
  </svg>;
}

// A shared reading desk. Only characters explicitly opened for visits appear.
export function RoomScene({ members }: { members?: CircleMember[] }) {
  const glow = useId();
  const animals = members ? members.flatMap(m => m.avatar ? [m.avatar] : []) : ["fox","owl","cat"] as const;
  const size = Math.min(1.32, 220 / Math.max(1, animals.length) / 46);
  return <svg viewBox="0 0 360 136" aria-hidden="true" className="w-full rounded-md border border-line">
    <defs><radialGradient id={glow}>
      <stop stopColor="#e5ac4a" stopOpacity=".33" /><stop offset="1" stopColor="#e5ac4a" stopOpacity="0" />
    </radialGradient></defs>
    <path fill="#1c2128" d="M0 0H360V136H0Z" />
    <path fill="#101a27" stroke="#435369" strokeWidth="3" d="M116 98V0H322V98Z" />
    <path fill="#2b3c51" d="M117 54L133 46L151 58L172 43L205 64L244 43L251 49L281 32L321 55V98H117Z" />
    <path fill="#1d2b3b" d="M117 57L152 69L194 48L241 64L304 41L321 47V97H117Z" />
    <path fill="#eddba6" d="M272 8a13 13 0 1 0 16 18A16 16 0 0 1 272 8" />
    <path stroke="#afc1cc" strokeWidth="1.7" strokeLinecap="round" d="M130 21h0m33-9h0m21 21h0m17-12h0m42 5h0m55-7h0m10 20h0M146 36h0" />
    <path stroke="#435369" strokeWidth="3" d="M221 0V98M116 40H322M109 98H329" />
    <path fill="#734c36" d="M0 109H360V125H0Z" />
    <path stroke="#dca362" strokeWidth="2" d="M0 110H360" />
    <path stroke="#846245" strokeWidth="4" fill="none" d="M13 107H56M34 107L12 61L54 30L68 39" />
    <path fill="#966b32" d="M53 61Q59 27 78 38Q93 40 93 61Z" />
    <ellipse cx="73" cy="60" rx="20" ry="4" fill="#ffe8a4" />
    <ellipse cx="84" cy="86" rx="105" ry="89" fill={`url(#${glow})`} />
    <path fill="#fad580" opacity=".08" d="M53 61L22 110H138L93 61Z" />
    <path fill="#688376" d="M336 91Q310 71 313 65Q330 63 336 91Q334 51 351 55Q355 62 338 88Q349 74 359 81Q354 90 336 91" />
    <path fill="#b06647" d="M322 89H351L348 108H325Z" />
    {animals.map((kind,i) => <g key={i} transform={`translate(${193 + (i - animals.length / 2) * 46 * size} ${109 - 45 * size}) scale(${size})`}>
      <Animal kind={kind} />
    </g>)}
    <path stroke="#d5bb84" strokeWidth="4" d="M48 105h42m-36-6h41" />
    <path stroke="#9f6045" strokeWidth="2" d="M46 108H91V102H46M96 102H53V96H96" />
  </svg>;
}
