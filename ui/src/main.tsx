import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const queryClient = new QueryClient({
  // Every request is user-initiated (first load, switching ranking, Refresh), so no automatic extras:
  // no refetch on focus or reconnect, no automatic retry (Refresh is the retry). A ranking fetched less
  // than a minute ago is reused as is when you switch back to it; the "last successful fetch" time shows its age.
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      // Default 'online' PAUSES a fetch while the browser is offline: fetchStatus 'paused', no request, no
      // error, no feedback. 'always' sends the request anyway: offline it fails fast (network error), the old
      // rows stay and the warning shows; there is never a paused or stuck request, and Refresh works as soon
      // as the connection is back. Requests are also cut off after a timeout (see api/monitoring.ts).
      networkMode: 'always',
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
