import { resolve } from 'node:path';

const IDLE_TIMEOUT_SECONDS = 60;
const MAX_REQUEST_BYTES = 16 * 1024 * 1024;

const build = resolve(process.cwd(), 'build');
await import(resolve(build, 'mime.conf.js'));
const { default: createHandler, build_options } = await import(resolve(build, 'handler.js'));
const { httpserver } = createHandler(build_options.assets ?? true);

const server = Bun.serve({
	hostname: process.env.HOST || '0.0.0.0',
	port: Number(process.env.PORT || 3000),
	idleTimeout: IDLE_TIMEOUT_SECONDS,
	maxRequestBodySize: MAX_REQUEST_BYTES,
	fetch: httpserver,
	error(error) {
		console.error(error);
		return new Response('Something went wrong. Try again in a moment.', { status: 500 });
	}
});
console.info(`Listening on ${server.hostname}:${server.port}`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.once(signal, async () => {
		await server.stop();
		process.exit(0);
	});
}
