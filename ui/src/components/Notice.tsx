import type { ReactNode } from 'react';

/** A warning that does not replace the data. "alert" is announced at once, "status" politely. */
export function Notice({ role, children }: { role: 'alert' | 'status'; children: ReactNode }) {
  return (
    <p
      className="m-0 mb-2 rounded-[2px] border border-[#dcc58f] bg-[#fbf4e6] px-[10px] py-[6px] text-[#6e5320]"
      role={role}
    >
      {children}
    </p>
  );
}
