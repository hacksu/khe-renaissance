import { prisma } from './prisma';

const DATABASE_TIMEOUT_MS = 3_000;

export async function healthResponse(): Promise<Response> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error('Database did not answer in time')), DATABASE_TIMEOUT_MS);
	});
	try {
		await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
		return Response.json({ status: 'ok' });
	} catch (error) {
		console.error('Health check failed', error);
		return Response.json({ status: 'database unavailable' }, { status: 503 });
	} finally {
		clearTimeout(timer);
	}
}
