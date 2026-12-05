import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { loopback } from './trackerNodeProcess';
import type { TrackerFixtureReceipts } from './trackerNodeProcess.types';

/** A loopback callback server that keeps the first body for each idempotency key. */
export async function notificationSink(port: number) {
	const receipts: TrackerFixtureReceipts = new Map();
	const server = createServer((request, response) => {
		void collectReceipt(request, response, receipts).catch(() => response.writeHead(500).end());
	});
	server.listen(port, '127.0.0.1');
	await once(server, 'listening');
	return {
		base: loopback(port),
		receipts,
		close: () => new Promise<void>((resolve) => server.close(() => resolve()))
	};
}

async function collectReceipt(
	request: IncomingMessage,
	response: ServerResponse,
	receipts: TrackerFixtureReceipts
) {
	const key = request.headers['idempotency-key'];
	const path = request.url ?? '';
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk);
	if (typeof key !== 'string') {
		response.writeHead(400).end();
		return;
	}
	if (!receipts.has(key))
		receipts.set(key, { path, body: JSON.parse(Buffer.concat(chunks).toString()) });
	response.writeHead(204).end();
}
