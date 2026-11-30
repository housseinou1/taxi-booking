import React from "react";

/**
 * Decorative Mauritanian login backdrop. These are vector shapes, not a
 * screenshot, so the background stays crisp on every iPhone/Android density.
 */
export default function AppLoginBackdrop({ app = "rider" }) {
  return (
    <div className={`app-login-backdrop app-login-backdrop--${app}`} aria-hidden="true">
      <svg
        className="app-login-backdrop__flag"
        viewBox="0 0 390 350"
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <linearGradient id="yalaFlagGreen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#007a4b" />
            <stop offset="0.5" stopColor="#00533a" />
            <stop offset="1" stopColor="#003b2b" />
          </linearGradient>
          <linearGradient id="yalaFlagRed" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e4002b" />
            <stop offset="1" stopColor="#9f001f" />
          </linearGradient>
          <linearGradient id="yalaCrescentGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe381" />
            <stop offset="0.45" stopColor="#f5b700" />
            <stop offset="1" stopColor="#b97800" />
          </linearGradient>
          <mask id="yalaCrescentMask">
            <rect x="-38" y="-38" width="76" height="92" fill="#fff" />
            <circle cx="0" cy="9" r="18" fill="#000" />
          </mask>
        </defs>
        <rect width="390" height="350" fill="url(#yalaFlagGreen)" />
        <path
          d="M0 0h390v55c-64 28-150 33-225 5C100 36 42 46 0 88Z"
          fill="url(#yalaFlagRed)"
        />
        <path
          d="M0 0h390v24c-86 19-161 8-225-12C96 1 45 10 0 31Z"
          fill="#a50024"
          opacity="0.55"
        />
        <path
          d="M0 73c55-31 115-35 183-8 79 32 145 27 207-4v48c-77 26-145 14-213-8C111 83 54 94 0 122Z"
          fill="#00945a"
          opacity="0.78"
        />
        <path
          d="M0 100c68-27 127-16 195 8 71 25 135 22 195-2v20c-69 19-136 14-202-9C124 95 62 91 0 123Z"
          fill="#f5b700"
          opacity="0.9"
        />
        <g transform="translate(195 35)">
          <circle
            cx="0"
            cy="14"
            r="25"
            fill="url(#yalaCrescentGold)"
            mask="url(#yalaCrescentMask)"
          />
          <path
            d="M0-30l6 13 15 2-11 10 2 15-12-6-12 6 2-15-11-10 15-2Z"
            transform="translate(0 -7)"
            fill="url(#yalaCrescentGold)"
          />
        </g>
      </svg>

      <svg
        className="app-login-backdrop__landscape"
        viewBox="0 0 390 180"
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <linearGradient id="yalaDuneGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f2c34d" />
            <stop offset="1" stopColor="#b87912" />
          </linearGradient>
          <linearGradient id="yalaDuneLight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe39a" />
            <stop offset="1" stopColor="#d99b1b" />
          </linearGradient>
        </defs>
        <path
          d="M0 125c52-19 79-53 127-48 28 3 44 22 74 18 42-6 48-25 86-13 44 14 63 55 103 55v43H0Z"
          fill="url(#yalaDuneGold)"
        />
        <path
          d="M0 148c45-5 66-39 111-36 39 3 59 26 94 20 35-7 43-39 81-32 43 8 57 48 104 39v41H0Z"
          fill="url(#yalaDuneLight)"
        />
        <path
          d="M300 87v53h-31V87h7V73h4V58h4V43h3v15h4v15h4v14h5v53h-31V87Z"
          fill="#d9a02b"
        />
        <rect x="281" y="64" width="32" height="7" rx="2" fill="#b77716" />
        <path d="M274 87h46v53h-46Z" fill="#d9a02b" />
        <path d="M270 87q27-23 54 0Z" fill="#b77716" />
        <rect x="293" y="105" width="8" height="35" rx="4" fill="#8c5b10" />
        <path d="M351 98v42" stroke="#8c5b10" strokeWidth="4" strokeLinecap="round" />
        <path d="M351 98c-15-16-30-10-32-1 12-4 24 2 32 12Z" fill="#137a45" />
        <path d="M351 92c12-17 28-13 30-3-10-3-22 3-30 13Z" fill="#137a45" />
        <path d="M348 108c11-13 24-10 28-1-9-2-19 2-26 10Z" fill="#137a45" />
        <path d="M368 100v40" stroke="#8c5b10" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M368 100c-9-12-19-9-22-3 8-1 16 3 22 10Z" fill="#137a45" />
        <path d="M368 97c8-10 18-8 20-2-7-1-14 3-20 9Z" fill="#137a45" />
        <path
          d="M0 163h390v17H0Z"
          fill="#d4002b"
          opacity="0.9"
        />
        <path
          d="M0 156h390v8H0Z"
          fill="#00945a"
          opacity="0.9"
        />
      </svg>
    </div>
  );
}
