import type { ReactNode } from 'react';

/** A warning that does not replace the data. "alert" is announced at once, "status" politely. */
export function Notice({ role, children }: { role: 'alert' | 'status'; children: ReactNode }) {
  return (
    <p className="mb-2 rounded-sm border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-900" role={role}>
      {children}
    </p>
  );
}
