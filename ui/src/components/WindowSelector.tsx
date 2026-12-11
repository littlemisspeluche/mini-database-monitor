import { WINDOW_OPTIONS, type WindowMinutes } from '../api/monitoring';

/** The time window of the ranking, its figures and the charts: 5, 15 or 60 minutes. */
export function WindowSelector({ minutes, onChange }: { minutes: WindowMinutes; onChange: (minutes: WindowMinutes) => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-sm border border-border-strong" role="group" aria-label="Time window">
      {WINDOW_OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          className={`cursor-pointer border-r border-border-strong px-2.5 py-0.5 text-xs last:border-r-0 focus-visible:-outline-offset-2 ${
            option === minutes
              ? 'bg-selected font-semibold text-accent'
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
