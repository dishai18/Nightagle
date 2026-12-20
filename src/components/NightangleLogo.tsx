import React from 'react';

interface NightangleLogoProps {
  size?: number;
  className?: string;
}

export const NightangleLogo: React.FC<NightangleLogoProps> = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="naCrestBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#8A2D58" />
        <stop offset="55%" stopColor="#5B1D3B" />
        <stop offset="100%" stopColor="#2E1642" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="url(#naCrestBg)" />
    <circle cx="32" cy="32" r="22" stroke="#F5D0FE" strokeOpacity="0.28" strokeWidth="1.4" />
    <path
      d="M19 41c5.5 6 15.2 6.5 21.8 1 4.5-3.8 6.5-9.6 5-15.2-2.8 4.5-7.6 7.2-13.1 7.2-6.4 0-11.6-4.1-13.1-10-2.1 5.5-2 12.1-.6 17z"
      fill="#FAF5FF"
    />
    <path
      d="M24.5 28.5c4.2-7.5 12.2-10.8 19.2-8.5-5.5 2.6-8.5 7.2-9 12.8-4-.5-7.7-2-10.2-4.3z"
      fill="#F9A8D4"
    />
    <path d="M43 16l1.3 3.2 3.2 1.3-3.2 1.3L43 25l-1.3-3.2-3.2-1.3 3.2-1.3L43 16z" fill="#FFF7FC" />
  </svg>
);
