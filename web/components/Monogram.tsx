/** Brand mark: a C in Prussian blue closed by a note call, the product's one idea. */
export default function Monogram({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <rect width="28" height="28" rx="7" fill="var(--ink)" />
      <path
        d="M19 9.6A6.6 6.6 0 1 0 19 18.4"
        fill="none"
        stroke="var(--on-ink)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <rect x="18.6" y="5.2" width="5" height="5" rx="1.2" fill="var(--note)" />
    </svg>
  );
}
