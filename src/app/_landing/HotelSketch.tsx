"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import styles from "./Portal.module.css";

const draw = "path, line, polyline, rect, ellipse";

export default function HotelSketch() {
  const ref = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const shapes = [...svg.querySelectorAll<SVGGeometryElement>(draw)]
      .filter((shape) => !shape.closest("defs") && !shape.closest(`.${styles.guides}`));
    shapes.forEach((shape, index) => {
      const length = shape.getTotalLength();
      if (!length) return;
      shape.style.strokeDasharray = `${length}`;
      shape.style.strokeDashoffset = `${length}`;
      shape.style.setProperty("--draw", `${0.12 + index * 0.02}s`);
    });
  }, []);

  return (
    <svg
      ref={ref}
      className={styles.sketch}
      viewBox="0 0 560 458"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
    >
      <defs>
        <pattern id="hotel-hatch" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 5L5 0" stroke="var(--line)" strokeWidth=".7" />
        </pattern>
        <g id="hotel-frond">
          <path d="M0 0Q19 -34 43 -18Q31 -20 25 -14L23 -17L22 -12L13 -7L12 -10Z" />
          <path d="M0 0Q28 -16 48 12Q34 4 29 5L27 0L26 4L13 1L12 -2L11 2Z" />
          <path d="M0 0Q27 -1 27 29L21 19L21 15L19 17L14 11L14 7L12 10Z" />
          <path d="M0 0Q-1 -24 17 -37Q10 -26 11 -18L7 -19L9 -15Z" />
        </g>
        <g id="hotel-palm" fill="var(--p)">
          <ellipse rx="20" ry="6" stroke="var(--line)" />
          <path d="M-4 0Q4 -44 -5 -84L-1 -85Q8 -47 4 0Z" />
          <path d="M-3 -5l6 -2M-2 -12l6 -2M-1 -19l6 -2M0 -26l5 -2M0 -33l5 -2M0 -40l5 -2M0 -47l4 -2M-1 -54l5 -2M-2 -61l5 -2M-2 -68l4 -2" strokeWidth=".8" />
          <g transform="translate(-3 -82)">
            <use href="#hotel-frond" />
            <use href="#hotel-frond" transform="scale(-1 1)" />
          </g>
        </g>
        <g id="hotel-balcony">
          <rect x="3" y="1" width="39" height="47" fill="var(--base)" />
          <path d="M6 47V4H42M24 4V46M10 4V46M38 4V46M28 20l6 -8M28 25l6 -8" strokeWidth="1" />
          <path d="M-2 50H45L51 46H4Z M-2 50V54H45V50 M45 54L51 50V46" />
          <path d="M-2 49V31H45V50M45 31L51 27V46M-2 31L4 27" fill="none" />
          <path d="M4 32v17M10 32v17M16 32v17M22 32v17M28 32v17M34 32v17M40 32v17" strokeWidth=".8" />
        </g>
        <g id="hotel-floor">
          <use href="#hotel-balcony" x="11" />
          <use href="#hotel-balcony" x="66" />
          <use href="#hotel-balcony" x="121" />
          <use href="#hotel-balcony" x="176" />
          <use href="#hotel-balcony" x="231" />
          <path d="M0 58H288" />
        </g>
        <g id="hotel-glass">
          <rect width="21" height="50" fill="var(--base)" />
          <path d="M2 49V3H20M2 12H20M6 32L14 22M6 37L14 27" strokeWidth="1" />
        </g>
        <g id="hotel-window">
          <rect width="26" height="43" />
          <path d="M0 4H22V43M12 4V43M0 16H22M4 32L9 24M4 37L9 29M-2 43H28V46H-2Z" strokeWidth="1" />
        </g>
        <g id="hotel-windows">
          <use href="#hotel-window" x="11" />
          <use href="#hotel-window" x="48" />
          <use href="#hotel-window" x="85" />
          <use href="#hotel-window" x="122" />
        </g>
      </defs>
      <g className={styles.guides} stroke="var(--line)" strokeWidth="1">
        <path d="M4 312L342 440L550 341M13 304L338 427L540 330M5 290L40 273M493 284L558 309M270 445L556 308M10 119L247 5M2 86L517 282M336 164V452M496 109V356M48 65V329" strokeDasharray="6 6" />
        <path d="M24 101H36M30 95V107M488 60H500M494 54V66M162 404H174M168 398V410M530 359H542M536 353V365" />
      </g>
      <path d="M20 293L337 414L498 336L528 346L335 438L8 313Z" fill="url(#hotel-hatch)" stroke="none" />
      <path d="M48 104L208 27.2L496 136.64L336 213.44Z" fill="var(--p)" />
      <path d="M62 104L208 34L482 137L336 207Z" fill="url(#hotel-hatch)" />
      <path d="M62 104L208 34L482 137M208 34V44M75 109L208 44L469 143" strokeWidth="1" />
      <g transform="translate(251 75)">
        <path d="M0 0L33 -16L103 10L70 27Z M0 0V22L70 49V27Z M70 27L103 10V32L70 49Z" fill="var(--p)" />
        <path d="M8 8L60 28M8 12L60 32M8 16L60 36M8 20L60 40M78 28V39L96 30V19Z" strokeWidth=".95" />
        <path d="M85 2V-44M74 -33H96M78 -40H92" />
      </g>
      <g transform="matrix(1 .38 0 1 48 104)" fill="var(--p)">
        <rect width="288" height="201" />
        <path d="M0 8H288M0 137H288M0 194H288" />
        <g transform="translate(24 -26)">
          <path d="M0 26V0H215V26M8 22H206" />
          <text x="9" y="17" fontFamily="Arial, sans-serif" fontSize="16" fontWeight="bold" letterSpacing="3.9" stroke="none" fill="var(--k)">ADRIATIC HOTEL</text>
        </g>
        <g className={styles.floor} style={{ "--step": 0 } as CSSProperties}>
          <use href="#hotel-floor" y="14" />
        </g>
        <g className={styles.floor} style={{ "--step": 1 } as CSSProperties}>
          <use href="#hotel-floor" y="78" />
        </g>
        <g className={styles.floor} style={{ "--step": 2 } as CSSProperties} transform="translate(8 143)">
          <use href="#hotel-glass" /><use href="#hotel-glass" x="28" />
          <use href="#hotel-glass" x="56" /><use href="#hotel-glass" x="84" />
          <use href="#hotel-glass" x="168" /><use href="#hotel-glass" x="196" />
          <use href="#hotel-glass" x="224" /><use href="#hotel-glass" x="252" />
        </g>
        <path d="M112 201V146H176V201Z M118 201V154H170V201H118M144 154V201M140 176V185M148 176V185" />
        <path d="M97 144H186L161 165H72Z M72 165V170H161V165 M161 170L186 149V144" />
        <path d="M77 170V218H81V170M154 170V218H158V170M87 161L104 147H174L157 161Z" />
        <path d="M93 213L109 201H181L165 213Z M93 213V217H165V213L181 201 M165 217L181 205V201" />
      </g>
      <g transform="matrix(1 -.48 0 1 336 213.44)" fill="var(--p)">
        <rect width="160" height="201" fill="var(--base)" />
        <path d="M0 8H160M0 72H160M0 136H160M0 194H160" />
        <g className={styles.floor} style={{ "--step": 1 } as CSSProperties}>
          <use href="#hotel-windows" y="17" />
        </g>
        <g className={styles.floor} style={{ "--step": 2 } as CSSProperties}>
          <use href="#hotel-windows" y="81" />
        </g>
        <path d="M12 201V146H105V201 M17 201V151H100V201 M117 201V146H150V201Z" />
        <path d="M17 155H100M17 160H100M17 165H100M17 170H100M17 175H100M17 180H100M17 185H100M17 190H100M17 195H100" strokeWidth=".9" />
        <text x="128" y="178" fontSize="15" stroke="none" fill="var(--k)" fontWeight="bold">P</text>
      </g>
      <g className={styles.palms}>
        <use href="#hotel-palm" transform="translate(46 330) scale(.91)" />
        <use href="#hotel-palm" transform="translate(497 359) scale(1.05)" />
        <use href="#hotel-palm" transform="translate(535 343) scale(.52)" />
      </g>
    </svg>
  );
}
