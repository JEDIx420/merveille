// Each butterfly wing folds along the thorax. Keep the facets on both sides
// identical so the pattern stays continuous as the two wings open.
function Wing({ gradient }: { gradient: string }) {
  return (
    <>
      <path d="M0 0L-34-47 -58-24 -49-6 -59 1 -22-3Z" fill="var(--middle)" />
      <path d="M0 0L-58-24 -49-6 -59 1 -22-3Z" fill="var(--shade)" />
      <path d="M0 0L-34-47 -49-32Z" fill="var(--light)" />
      <path d="M-10-3L-50-20 -44-12Z" fill="#ffc897" />
      <path d="M-6 0L-31-47 28-65 45-55 38-26 14 0Z" fill={gradient} />
      <path d="M-6 0L-31-47 28-65 -5-33Z" fill="var(--light)" />
      <path d="M-31-47L-19-29 28-65Z" fill="var(--middle)" />
      <path d="M-6 0L28-65 45-55 38-26 14 0Z" fill="var(--middle)" />
      <path d="M-6 0L45-55 38-26 14 0Z" fill="var(--shade)" />
      <path d="M1-3L34-40 33-28Z" fill="#ffbf8b" />
      <path d="M-6 0L-5-33 0-26Z" fill="var(--paper)" />
      <path d="M11-1L34-21 26-9Z" fill="var(--paper)" />
      <path d="M25-62L36-58 29-51 21-51Z" fill="var(--paper)" />
    </>
  );
}
export function Butterfly({ gradient }: { gradient: string }) {
  return (
    <>
      <g data-back-wing>
        <Wing gradient={gradient} />
      </g>
      <g data-front-wing>
        <Wing gradient={gradient} />
      </g>
      <path d="M-32 0L-8-5 15-4 22 0 15 4 -8 5Z" fill="var(--shade)" />
      <path d="M-32 0L14-3 22 0Z" fill="#ffda9e" />
      <path
        d="M14 0Q31-3 39-16M14 0Q31 3 39 16"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>
  );
}
export function Sailboat({ gradient }: { gradient: string }) {
  return (
    <>
      <g
        data-ripple
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <path d="M-85 7H-48M-34 8H8M-48 13H-17M-6 14H21M30 7H54" />
      </g>
      <path d="M-7-97V-9" stroke="var(--shade)" strokeWidth="3" />
      <g transform="translate(-7 -96)">
        <path data-flag d="M0 0L-31 3 -24 8 -30 15 0 11Z" fill="#ff865e" />
      </g>
      <path d="M-12-77L-12-20 -62-20Z" fill="var(--middle)" />
      <path d="M-12-77L-12-20 -27-29Z" fill="var(--paper)" />
      <path d="M-12-77L-27-29 -62-20Z" fill="var(--light)" />
      <path d="M-5-88L57-20 -5-18Z" fill={gradient} />
      <path d="M-5-88L21-33 57-20Z" fill="var(--light)" />
      <path d="M-5-88L-5-18 8-31Z" fill="var(--middle)" />
      <path d="M-5-18L21-33 57-20Z" fill="var(--shade)" opacity=".7" />
      <path d="M-66-24L76-25 40 0 -42 0Z" fill="var(--middle)" />
      <path d="M-66-24L15-8 76-25Z" fill="var(--shade)" />
      <path d="M-66-24L15-8 -42 0Z" fill="var(--light)" />
      <path d="M15-8L76-25 40 0Z" fill={gradient} />
      <path d="M-66-24L-42 0 -32-2Z" fill="var(--paper)" />
    </>
  );
}
export function Dart({ gradient }: { gradient: string }) {
  return (
    <>
      <path d="M-54-40L75-7 -20 5Z" fill={gradient} />
      <path d="M-54-40L75-7 -32-17Z" fill="var(--light)" />
      <path d="M-20 5L75-7 -35 32Z" fill="var(--shade)" />
      <path d="M-9 11L75-7 -35 32Z" fill="var(--middle)" />
      <path d="M-9 11L75-7 -54 46Z" fill="var(--light)" />
      <path d="M-9 11L75-7 -29 18Z" fill="var(--paper)" />
    </>
  );
}
