export type BulkEmailRun = { total: number; sent: number; failed: number; running: boolean };

type Options = { attempts?: number; pauseMs?: number };

const runs = new Map<string, BulkEmailRun>();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const bulkEmailRun = (kind: string): BulkEmailRun | null => {
    const run = runs.get(kind);
    return run ? { ...run } : null;
};

export const startBulkEmail = <T>(
    kind: string,
    messages: T[],
    send: (message: T) => Promise<void>,
    { attempts = 3, pauseMs = 500 }: Options = {}
): Promise<void> | null => {
    if (runs.get(kind)?.running) return null;
    const run: BulkEmailRun = { total: messages.length, sent: 0, failed: 0, running: true };
    runs.set(kind, run);

    const deliver = async (message: T) => {
        for (let attempt = 1; ; attempt++) {
            try {
                await send(message);
                return true;
            } catch (e) {
                if (attempt === attempts) {
                    console.error(`Failed to send ${kind} email`, e);
                    return false;
                }
                await pause(pauseMs * 2 ** attempt);
            }
        }
    };

    return (async () => {
        for (const message of messages) {
            if (await deliver(message)) run.sent++;
            else run.failed++;
            await pause(pauseMs);
        }
        run.running = false;
    })();
};
