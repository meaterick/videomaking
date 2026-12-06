// Sticker icons drawn as SVG (the render has no emoji font). 200×200 viewBox, thick outlines.
const O = { stroke: "#1a1a1a", strokeWidth: 10, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

const ICONS: Record<string, (t: number) => React.ReactNode> = {
  "!": () => (
    <g {...O} fill="#ff4b3e">
      <path d="M78 22 h44 l-8 104 h-28 z" />
      <circle cx="100" cy="160" r="20" />
    </g>
  ),
  "?": () => (
    <g {...O} fill="#4aa3ff">
      <path d="M58 68 C58 24 142 20 144 66 C146 100 108 104 108 132 h-28 C78 92 116 88 114 68 C112 50 86 50 86 70 z" />
      <circle cx="94" cy="166" r="18" />
    </g>
  ),
  "!?": () => (
    <g {...O}>
      <g fill="#ff4b3e">
        <path d="M34 26 h38 l-7 96 h-24 z" />
        <circle cx="53" cy="156" r="17" />
      </g>
      <g fill="#4aa3ff">
        <path d="M96 66 C96 26 170 22 172 64 C174 96 140 100 140 126 h-26 C112 90 146 86 144 66 C142 50 120 50 120 68 z" />
        <circle cx="127" cy="160" r="16" />
      </g>
    </g>
  ),
  anger: (t) => (
    <g {...O} fill="#ff3b3b" transform={`rotate(${Math.sin(t * 18) * 6} 100 100)`}>
      <path d="M86 30 C86 66 70 82 34 84 L34 62 C58 60 64 52 64 30 z" />
      <path d="M114 30 C114 66 130 82 166 84 L166 62 C142 60 136 52 136 30 z" />
      <path d="M86 170 C86 134 70 118 34 116 L34 138 C58 140 64 148 64 170 z" />
      <path d="M114 170 C114 134 130 118 166 116 L166 138 C142 140 136 148 136 170 z" />
    </g>
  ),
  sweat: (t) => (
    <g {...O} fill="#6cc7ff" transform={`translate(0 ${(t * 40) % 24})`}>
      <path d="M100 24 C126 70 150 96 150 128 C150 160 126 178 100 178 C74 178 50 160 50 128 C50 96 74 70 100 24 z" />
      <path d="M78 128 C78 146 88 156 100 158" fill="none" stroke="#fff" strokeWidth="8" />
    </g>
  ),
  sparkle: (t) => (
    <g {...O} fill="#ffd93b">
      <path transform={`rotate(${t * 40} 100 100)`} d="M100 14 L116 84 L186 100 L116 116 L100 186 L84 116 L14 100 L84 84 z" />
      <path d="M160 24 L166 44 L186 50 L166 56 L160 76 L154 56 L134 50 L154 44 z" fill="#fff6b0" strokeWidth="6" />
    </g>
  ),
  heart: (t) => (
    <g {...O} fill="#ff4f8b" transform={`translate(100 100) scale(${1 + 0.08 * Math.sin(t * 12)}) translate(-100 -100)`}>
      <path d="M100 172 C40 128 18 98 22 66 C26 34 70 22 100 58 C130 22 174 34 178 66 C182 98 160 128 100 172 z" />
    </g>
  ),
  zzz: (t) => (
    <g {...O} fill="#9fb4ff" fontFamily="Black Han Sans" fontSize="0">
      {[0, 1, 2].map((i) => {
        const y = 160 - i * 52 - ((t * 30) % 20);
        const s = 0.6 + i * 0.25;
        return <path key={i} transform={`translate(${30 + i * 46} ${y}) scale(${s})`} d="M0 0 h60 v14 l-38 40 h40 v16 h-64 v-14 l38 -40 h-36 z" />;
      })}
    </g>
  ),
  bulb: (t) => (
    <g {...O}>
      <g stroke="#ffcf3b" strokeWidth="9" opacity={0.6 + 0.4 * Math.abs(Math.sin(t * 6))}>
        <path d="M100 6 v18 M30 40 l14 12 M170 40 l-14 12 M12 104 h18 M170 104 h18" />
      </g>
      <path d="M100 34 C58 34 42 66 46 92 C50 118 72 128 74 150 h52 C128 128 150 118 154 92 C158 66 142 34 100 34 z" fill="#ffe14d" />
      <path d="M76 150 h48 v14 h-48 z M80 164 h40 v12 h-40 z" fill="#b9bec6" />
    </g>
  ),
  shock: (t) => (
    <g {...O} fill="#ffe14d" transform={`translate(${Math.sin(t * 40) * 4} 0)`}>
      <path d="M116 10 L50 108 h40 L74 190 L150 82 h-42 z" />
    </g>
  ),
  music: (t) => (
    <g {...O} fill="#1a1a1a" transform={`rotate(${Math.sin(t * 8) * 10} 100 100)`}>
      <path d="M78 40 L156 22 v100" fill="none" strokeWidth="12" />
      <path d="M78 40 v108" fill="none" strokeWidth="12" />
      <ellipse cx="58" cy="150" rx="24" ry="18" />
      <ellipse cx="136" cy="124" rx="24" ry="18" />
    </g>
  ),
  dots: (t) => (
    <g {...O} fill="#ffffff">
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={46 + i * 54} cy={110 - Math.max(0, Math.sin(t * 8 - i * 0.8)) * 16} r="17" />
      ))}
    </g>
  ),
  steam: (t) => (
    <g {...O} fill="#f1f3f6">
      {[0, 1].map((i) => {
        const k = (t * 1.6 + i * 0.5) % 1;
        return <ellipse key={i} cx={60 + i * 80} cy={140 - k * 60} rx={30 + k * 20} ry={22 + k * 12} opacity={1 - k * 0.6} />;
      })}
    </g>
  ),
  tear: (t) => (
    <g {...O} fill="#6cc7ff" transform={`translate(0 ${(t * 50) % 40})`}>
      <path d="M100 30 C120 70 140 96 140 124 C140 150 122 166 100 166 C78 166 60 150 60 124 C60 96 80 70 100 30 z" />
    </g>
  ),
  skull: (t) => (
    <g {...O} fill="#f5f7fb" transform={`translate(0 ${-((t * 30) % 30)})`} opacity={0.95}>
      <path d="M100 24 C56 24 36 56 36 92 C36 126 54 146 54 172 L72 158 L88 176 L100 160 L112 176 L128 158 L146 172 C146 146 164 126 164 92 C164 56 144 24 100 24 z" />
      <circle cx="78" cy="88" r="12" fill="#1a1a1a" stroke="none" />
      <circle cx="122" cy="88" r="12" fill="#1a1a1a" stroke="none" />
      <ellipse cx="100" cy="122" rx="12" ry="14" fill="#1a1a1a" stroke="none" />
    </g>
  ),
};

export const Sticker: React.FC<{ icon: string; t: number; size: number }> = ({ icon, t, size }) => (
  <svg width={size} height={size} viewBox="0 0 200 200" style={{ overflow: "visible", filter: "drop-shadow(0 6px 0 rgba(0,0,0,0.25))" }}>
    {(ICONS[icon] ?? ICONS["!"])(t)}
  </svg>
);

export const ClockIcon: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="42" fill="#fff" stroke="#1a1a1a" strokeWidth="8" />
    <path d="M50 24 V50 L66 60" fill="none" stroke="#1a1a1a" strokeWidth="8" strokeLinecap="round" />
  </svg>
);
