/** The HomeWorth mark: a timber survey stake with a twist of flagging tape. */
export function StakeMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M8 3.5v17.5" stroke="#b9874e" strokeWidth="2.6" strokeLinecap="square" />
      <path d="M8 21l-1.3 1.6M8 21l1.3 1.6" stroke="#b9874e" strokeWidth="1.2" />
      <path d="M8.6 4.6c4 .3 7.6 1.6 11.4 4.3-3.6.4-7.2.2-11.4-1.4z" fill="#ff3e8a" />
      <path d="M8.6 8.2c3.2.6 6.1 2 8.9 4.5-2.9.1-5.8-.4-8.9-2z" fill="#ff3e8a" opacity=".75" />
    </svg>
  );
}
