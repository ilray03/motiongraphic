import React from 'react';

interface BrandMarkProps {
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 26 }) => (
  <span
    className="mark"
    style={{
      width: size,
      height: size,
      borderRadius: Math.round(size * 0.27),
      background: 'linear-gradient(135deg, #FFC84A, #F7A63A)',
      display: 'grid',
      placeItems: 'center',
      flexShrink: 0,
    }}
  >
    <svg
      width={Math.round(size * 0.65)}
      height={Math.round(size * 0.28)}
      viewBox="64 18 148 40"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M70 52 C86 30 102 30 116 44 C130 58 146 58 160 40 C174 22 192 22 206 36"
        stroke="#111214"
        strokeWidth="14"
        strokeLinecap="round"
      />
    </svg>
  </span>
);
