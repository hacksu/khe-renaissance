export function keepFresh(refresh: () => Promise<void>, intervalMs: number, onConnection: (connected: boolean) => void): () => void {
	let stopped = false;
	let busy = false;

	const tick = async () => {
		if (busy || stopped || document.hidden) return;
		busy = true;
		try {
			const response = await fetch('/health', { cache: 'no-store' });
			if (stopped) return;
			onConnection(response.ok);
			if (response.ok) await refresh();
		} catch {
			if (!stopped) onConnection(false);
		} finally {
			busy = false;
		}
	};

	const timer = setInterval(tick, intervalMs);
	document.addEventListener('visibilitychange', tick);
	return () => {
		stopped = true;
		clearInterval(timer);
		document.removeEventListener('visibilitychange', tick);
	};
}
