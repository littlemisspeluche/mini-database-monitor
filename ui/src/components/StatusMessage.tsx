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
      className={`rounded-sm bg-surface ${
        bare ? 'px-3 py-7' : `border px-4 py-6 ${isError ? 'border-red-300' : 'border-border'}`
      } ${isError ? 'text-red-800' : 'text-text-muted'}`}
      role={isError ? 'alert' : 'status'}
    >
      <p className={`mb-1 font-semibold ${isError ? '' : 'text-text'}`}>{title}</p>
      {children && <p className="wrap-anywhere">{children}</p>}
    </div>
  );
}
