import React from 'react';

/** Logo: one plot of land split into four parcels (the four branches), with a canal. */
export function Mark({ size = 34 }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M6 6h20v20H6z" />
        <path d="M6 15h11l1 11M17 15l2-9M18 20h8" />
      </g>
      <path className="mark-canal" d="M6 24c6-3 9 1 20-5" fill="none" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * Survey-map lines behind the header: irregular field boundaries and a canal,
 * drawn in once when the page opens.
 */
export function FieldLines() {
  const plots = [
    'M0 38 L130 30 L250 44 L380 26 L520 40 L640 22 L800 36 L960 20 L1200 34',
    'M0 92 L150 84 L290 98 L420 80 L560 94 L700 78 L860 90 L1020 74 L1200 88',
    'M120 0 L130 30 L150 84 L142 140', 'M250 44 L290 98 L300 140', 'M380 26 L370 0',
    'M420 80 L440 140', 'M520 40 L560 94', 'M640 22 L630 0', 'M700 78 L690 140',
    'M800 36 L860 90', 'M960 20 L950 0', 'M1020 74 L1040 140', 'M1110 28 L1130 82',
  ];
  return (
    <svg className="fieldlines" viewBox="0 0 1200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {plots.map((d, i) => <path key={i} d={d} style={{ '--d': `${i * 60}ms` }} />)}
      <path className="canal" d="M0 120 C180 104 300 132 470 112 S760 70 930 100 S1120 128 1200 110" style={{ '--d': '200ms' }} />
    </svg>
  );
}
