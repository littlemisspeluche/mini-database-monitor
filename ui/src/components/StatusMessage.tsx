import type { ReactNode } from 'react';

interface Props {
  variant: 'empty' | 'error';
  title: string;
  /** Without its own border, for use inside the table. */
  bare?: boolean;
  children?: ReactNode;
}

/** Empty messages are announced politely, errors immediately. (Loading is announced by the table skeleton.) */
export function StatusMessage({ variant, title, bare = false, children }: Props) {
  const isError = variant === 'error';
  return (
    <div
      className={`rounded-[2px] bg-surface ${
        bare ? 'border-0 px-3 py-7' : `border px-4 py-6 ${isError ? 'border-[#c4707a]' : 'border-border'}`
      } ${isError ? 'text-[#8f2f3b]' : 'text-text-muted'}`}
      role={isError ? 'alert' : 'status'}
    >
      <p className={`m-0 mb-1 font-semibold ${isError ? 'text-[#8f2f3b]' : 'text-text'}`}>{title}</p>
      {children && <p className="m-0 [overflow-wrap:anywhere]">{children}</p>}
    </div>
  );
}
