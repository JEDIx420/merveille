import brand from "../../../../brand/identity.json";
import styles from "./flow-art.module.css";

export function FlowArt({ postcard = false, compact = false }: {
  postcard?: boolean;
  compact?: boolean;
}) {
  return (
    <svg aria-hidden="true" className={postcard || compact ? undefined : styles.panorama}
      viewBox="0 0 360 104" width={postcard ? 226 : 360} height={postcard ? 80 : 104}
      x={postcard ? -46 : undefined} y={postcard ? 7 : undefined}
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className={styles.tracks}>
        <path d="M12 72H52M40 57H70M117 86h37M206 18h36M297 63h29M308 75h34"
          stroke="currentColor" opacity=".32" strokeWidth="2" />
        <path d="M26 70C93 70 90 22 133 22c44 0 18 53-4 31-25-26 36-45 67 1 17 26 50 19 73 0"
          stroke="var(--studio-accent)" strokeWidth="2.6" strokeDasharray="5 7"/>
        <g transform="translate(92 43) rotate(-14)">
          <rect x="-23" y="-19" width="45" height="42" rx="11" fill={brand.tile} />
          <rect x="-17" y="-23" width="43" height="40" rx="10" fill="#fff" stroke={brand.canvas} strokeWidth="2"/>
          <path d="m-5 -2 6 6 13-14" stroke={brand.tile} strokeWidth="4.5"/>
        </g>
        <g transform="translate(267 49) rotate(-9)">
          <path d="M-32-10 53-29 15 34 4 11Z" fill={brand.primary} stroke={brand.canvas} strokeWidth="2"/>
          <path d="M-6 3 53-29 2 29Z" fill={brand.tile} stroke={brand.canvas} strokeWidth="2"/>
          <path d="M4 11 53-29 15 34Z" fill={brand.secondary} stroke={brand.canvas} strokeWidth="2"/>
          <path d="m4 11-2 18 7-8Z" fill={brand.canvas}/>
        </g>
        <path fill={brand.highlight} d="M54 17Q55 27 65 28 55 29 54 39 53 29 43 28 53 27 54 17ZM210 27Q211 41 225 42 211 43 210 57 209 43 195 42 209 41 210 27Z"/>
        <circle cx="173" cy="73" r="4" fill={brand.secondary}/>
        <circle cx="330" cy="41" r="3" fill={brand.highlight}/>
      </g>
    </svg>
  );
}
