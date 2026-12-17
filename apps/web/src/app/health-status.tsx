import { useEffect, useState } from 'react';
import styles from './health-status.module.css';

type Health =
  | { state: 'loading' }
  | { state: 'ok'; status: string }
  | { state: 'error'; message: string };

/** Small pill showing whether the backend API is reachable. */
export function HealthStatus() {
  const [health, setHealth] = useState<Health>({ state: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/health', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body: { status: string } = await res.json();
        setHealth({ state: 'ok', status: body.status });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setHealth({
          state: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <p className={styles.health} data-state={health.state}>
      API:{' '}
      {health.state === 'loading' && 'checking…'}
      {health.state === 'ok' && health.status}
      {health.state === 'error' && `unreachable (${health.message})`}
    </p>
  );
}
