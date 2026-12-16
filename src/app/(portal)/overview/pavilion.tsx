import { useId } from "react";
import styles from "./pavilion.module.css";

/** The same little architectural print sits inside the Inbox postcard. */
export function Pavilion({ postcard = false }: { postcard?: boolean }) {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      className={postcard ? undefined : styles.panorama}
      viewBox="0 0 360 104"
      width={postcard ? 274 : 360}
      height={postcard ? 80 : 104}
      x={postcard ? -57 : undefined}
      y={postcard ? 7 : undefined}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id + "sun"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#ffdb8a" />
          <stop offset="1" stopColor="#f18f6c" />
        </linearGradient>
        <linearGradient id={id + "glass"} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#253d41" />
          <stop offset=".74" stopColor="#568083" />
          <stop offset="1" stopColor="#9cbfba" />
        </linearGradient>
        <g id={id + "tree"}>
          <path fill="#46786c" d="M0 0C-7 0-7-9-6-18c1-12 2-26 6-31 4 5 6 29 6 34C6-2 5 0 0 0Z" />
          <path fill="#76ae92" d="M0-49C-6-37-11 3 0 0Z" />
          <path d="M0 6v-37m0 21 4-5m-4 1-4-6" stroke="#203b39" />
        </g>
      </defs>
      {/* Setting sun, two swifts, receding ridges */}
      <circle className={styles.sun} cx="236" cy="35" r="27" fill={`url(#${id}sun)`} />
      <g stroke="var(--ui-text-secondary)" strokeWidth="1.2">
        <path d="M84 17q5-1 8 3 2-5 9-6M100 24q4 0 6 3 1-4 6-5" />
      </g>
      <path className={styles.far} d="M0 63q16-4 34-17c34-26 61 14 105 12l85-8c20-1 42-18 56-17 22 2 39 29 80 22v37H0Z" />
      <path className={styles.near} d="M0 44c48 1 79 27 111 24l136-7c53 4 59-28 113-36v68H0Z" />
      <path fill="#275048" d="M0 86c36-16 74-5 99-17 25-13 137 8 182 4 37-4 53-16 79-17v37H0Z" />
      <g fill="#edf2dd" opacity=".58">
        <path d="M257 20h22q-5-3-8-2-5-6-10 0-3 0-4 2M116 9h23q-4-3-8-2-4-4-9 0-4 0-6 2" />
      </g>
      <use href={"#" + id + "tree"} transform="translate(308 82) scale(.84)" />
      <use href={"#" + id + "tree"} transform="translate(320 81) scale(1.22)" />
      <use href={"#" + id + "tree"} transform="translate(333 79) scale(.7)" />
      {/* Walls and deep terraces */}
      <path fill="#e8d6b4" d="M119 57V25h94v32h62v30H70V57Z" />
      <path fill="#a98267" d="M119 57V25h10v32H70v30h11V57Zm81-32h13v32h-13Z" />
      <path fill="#715047" d="M100 21h124v6H100zM52 50h238v8H52z" />
      <path fill="#ffe6be" d="M100 21h124v4H100zM52 50h238v5H52z" />
      <path fill={`url(#${id}glass)`} d="M137 28h58v22h-58ZM89 58h78v29H89Zm111 0h59v29h-59Z" />
      <path fill="#c8e3ce" opacity=".3" d="m153 28 11 0-14 22h-11ZM119 58h24l-25 29H94Zm113 0h15l-25 29h-15Z" />
      <path stroke="#203435" strokeWidth="1.4" d="M138 28v22m18-22v22m20-22v22m18-22v22M89 58v29m20-29v29m20-29v29m20-29v29m18-29v29m34-29v29m19-29v29m19-29v29m20-29v29" />
      <path fill="#694539" d="M175 58h18v29h-18zM275 58h3v29h-3z" />
      <path stroke="#d2946e" strokeWidth="1.5" d="M178 61v25m3-25v25m3-25v25m3-25v25m3-25v25" />
      <path stroke="#f6cd84" d="M229 58v10m-4 2q4-6 8 0z" />
      <path fill="#f6cd84" d="M225 70q4-6 8 0z" />
      <path fill="#604a41" d="M58 87h233v4H58z" />
      <path fill="#f0d7b4" d="M58 86h233v3H58Zm100 5h47v2h-47Z" />
      <use href={"#" + id + "tree"} transform="translate(28 84) scale(.94)" />
      <use href={"#" + id + "tree"} transform="translate(44 85) scale(1.36)" />
      <use href={"#" + id + "tree"} transform="translate(59 86) scale(.72)" />
      <g fill="#5e9273">
        <path d="M9 92q3-21 24-13c4-6 14-6 17 2 11-5 21-2 21 11ZM271 92c2-14 21-16 28-10 11-10 26-6 29 10Z" />
      </g>
      <path fill="#376156" d="M0 91q8-10 21-6c10-8 16-5 24 2q14-5 20 4h210c12-3 18-9 25-4 4-6 16-5 23 1q20-21 37-12v28H0Z" />
      <path fill="#7aa6a0" d="M85 94h208l-10 10H32Z" />
      <path stroke="#d6d6b8" d="M126 96h29m4 0h5m32 4h7m6 0h19m3-3h12m-143 4h14" />
    </svg>
  );
}
