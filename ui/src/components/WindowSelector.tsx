import { WINDOW_OPTIONS, type WindowMinutes } from '../api/monitoring';

/** The time window of the ranking, its figures and the charts: 5, 15 or 60 minutes. */
export function WindowSelector({ minutes, onChange }: { minutes: WindowMinutes; onChange: (minutes: WindowMinutes) => void }) {
  return (
    <div className="ml-auto mr-3 inline-flex overflow-hidden rounded-[2px] border border-border-strong" role="group" aria-label="Time window">
      {WINDOW_OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          className={`cursor-pointer border-0 border-r border-border-strong px-[10px] py-[2px] text-[12px] last:border-r-0 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 ${
            option === minutes
              ? 'bg-[#e6eef7] font-semibold text-accent hover:bg-[#e6eef7]'
              : 'bg-surface text-text hover:bg-hover'
          }`}
          aria-pressed={option === minutes}
          onClick={() => onChange(option)}
        >
          {option} min
        </button>
      ))}
    </div>
  );
}
