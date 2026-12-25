export function ArogyamLogo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Arogyam"
    >
      <defs>
        <linearGradient id="aroCrossGrad" x1="18" y1="62" x2="54" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#125A73" />
          <stop offset="55%" stopColor="#1B9999" />
          <stop offset="100%" stopColor="#5BE0CE" />
        </linearGradient>
        <linearGradient id="aroLeafGrad" x1="42" y1="58" x2="67" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#26A69A" />
          <stop offset="55%" stopColor="#5DD3B6" />
          <stop offset="100%" stopColor="#A5EEDB" />
        </linearGradient>
        <linearGradient id="aroArcGrad" x1="14" y1="52" x2="58" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#28A9A3" />
          <stop offset="100%" stopColor="#7EE8D8" />
        </linearGradient>
      </defs>

      {/* Circular framing crescent arc */}
      <path
        d="M36 62C20 59.5 11 45 14 29.5C17 14 31.5 5 46.5 8.5C51.5 9.6 56 12 59.5 15.5"
        stroke="url(#aroArcGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Upper-right small medical plus */}
      <path
        d="M62 12V20M58 16H66"
        stroke="#4FD6C4"
        strokeWidth="3.4"
        strokeLinecap="round"
      />

      {/* Rounded medical cross body */}
      <rect x="29" y="16" width="18" height="44" rx="5" fill="url(#aroCrossGrad)" />
      <rect x="17" y="28" width="28" height="18" rx="5" fill="url(#aroCrossGrad)" />

      {/* Swooping white human care cutout */}
      <path
        d="M27 32C35 37 38 45 36.5 60H41C42.5 47 47.5 36.5 57.5 29.5C47.5 32.5 41.5 36.5 39 40.5C36.5 36.5 32.5 33.5 27 32Z"
        fill="#FFFFFF"
      />
      <circle cx="40.5" cy="30.5" r="3.4" fill="#FFFFFF" />

      {/* Soft mint leaf rising from lower-right */}
      <path
        d="M42.5 60C58 58 67.5 46 65.5 28C55.5 33.5 46.5 44 42.5 60Z"
        fill="url(#aroLeafGrad)"
      />
      <path
        d="M45 57C50 49 55 43 60.5 37.5"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.88"
      />
    </svg>
  );
}
