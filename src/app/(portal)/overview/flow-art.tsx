import brand from "../../../../brand/identity.json";
import styles from "./flow-art.module.css";

export function FlowArt({ postcard = false, compact = false }: {
  postcard?: boolean;
  compact?: boolean;
}) {
  return (
    <svg aria-hidden="true" className={postcard || compact ? undefined : styles.panorama}
      viewBox="0 0 360 104" width={postcard ? 274 : 360} height={postcard ? 80 : 104}
      x={postcard ? -57 : undefined} y={postcard ? 7 : undefined}
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth="1.2" stroke="currentColor" opacity=".21">
        <circle cx="101" cy="48" r="42" strokeDasharray="1 5" />
        <circle cx="264" cy="54" r="38" strokeDasharray="1 5" />
        <path d="M19 69Q109 -21 185 54T344 34" />
      </g>
      <g className={styles.tracks} strokeWidth="10">
        <path stroke={brand.secondary} d="M31 56C69 56 68 84 109 84S185 21 227 21S269 74 324 74" />
        <path stroke={brand.highlight} d="M48 36C94 36 81 66 118 66S167 26 201 26S248 87 294 87" />
        <path stroke={brand.primary} strokeWidth="15" d="M12 82C50 82 68 20 110 20S173 84 220 84S276 31 346 31" />
      </g>
      <g transform="translate(95 32) rotate(-14)">
        <rect x="-18" y="-18" width="36" height="36" rx="11" fill="#fff" stroke={brand.canvas} strokeWidth="2"/>
        <path d="m-8 0 5 5 11-11" stroke={brand.canvas} strokeWidth="3.5"/>
      </g>
      <g transform="translate(255 54) rotate(12)">
        <circle r="21" fill={brand.canvas} stroke="#fff" strokeWidth="2"/>
        <path fill={brand.highlight} d="M0-15Q2-2 15 0Q2 2 0 15Q-2 2-15 0Q-2-2 0-15Z"/>
      </g>
      <circle cx="154" cy="15" r="4" fill={brand.secondary}/>
      <circle cx="203" cy="65" r="4" fill={brand.primary}/>
      <circle cx="315" cy="54" r="4" fill={brand.highlight}/>
    </svg>
  );
}
