/**
 * Run by Bun, as a build runs the part tester, and prints one JSON line: what a review finds
 * after the tester's browser closed. The reviewer's model stream goes through the real relay
 * to a provider on this computer, and a collection comes while it streams, as the tester's own
 * does a few seconds into a review (#1363). Vitest's Node closes no descriptor twice, so the
 * check is a probe in the runtime the build uses.
 */
import { fstatSync, openSync } from 'node:fs';
import { ProviderRequestGate } from '../../../src/adapters/agents-providers/module-task-runner-adapter/ProviderRequestGate';
import { openPartPage } from '../../../src/commands/development-tooling/build-command/part-tester/partPage';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const frame = (event: object) => `data: ${JSON.stringify(event)}\n\n`;
const thought = (tokens: number) => ({
	type: 'thinking_delta',
	thinking: '',
	estimated_tokens: tokens
});
/** A review as the provider streams it: its usage, a count of thought a beat, the answer at once. */
const frames = [
	frame({ type: 'message_start', message: { usage: { input_tokens: 189_900 } } }),
	...[50, 300, 650, 900, 1200, 1450].map((tokens) =>
		frame({ type: 'content_block_delta', index: 0, delta: thought(tokens) })
	),
	frame({ type: 'content_block_delta', index: 0, delta: { signature: 's'.repeat(37_000) } }),
	frame({ type: 'message_stop' })
];
const first = { role: 'user', content: 'Review these two pictures.' };
const headers = { authorization: 'Bearer fixture', 'content-type': 'application/json' };

/** The tester's browser, opened and closed as one judging does: nothing of it is held after. */
async function judged() {
	const page = await openPartPage(await partSightScript(), process.env.LD_LIBRARY_PATH);
	await page.close();
}
await judged();

const provider = Bun.serve({
	...{ hostname: '127.0.0.1', port: 0, idleTimeout: 0 },
	fetch: () => {
		const sent = frames.values();
		const body = new ReadableStream<string>({
			async pull(stream) {
				const next = sent.next();
				if (next.done) stream.close();
				else stream.enqueue(next.value);
				await pause(100);
			}
		});
		return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
	}
});
/** The relay's own call, sent to the provider on this computer instead of the real one. */
const forward = ((destination: URL, init?: RequestInit) =>
	fetch(`http://127.0.0.1:${provider.port}${destination.pathname}`, init)) as typeof fetch;
const gate = new ProviderRequestGate('claude', () => null, forward);
const ask = (messages: object[]) =>
	fetch(gate.origin + '/v1/messages', {
		...{ method: 'POST', headers, body: JSON.stringify({ messages }) }
	});

// What a review opens before its first request: the queue's database, the reviewer's pipes.
const held = Array.from({ length: Number(process.argv[2] ?? 0) }, () => openSync('/dev/null', 'r'));
const stillOpen = () =>
	held.filter((descriptor) => {
		try {
			return Boolean(fstatSync(descriptor));
		} catch {
			return false;
		}
	}).length;
const wanted = frames.join('');
const seen = { stream: '', usage: 'not asked: the stream did not end' as string | number };
const said = () =>
	console.log(
		JSON.stringify({
			stream:
				seen.stream === wanted
					? 'every byte, in order'
					: `${seen.stream.length} of ${wanted.length} bytes`,
			usageCounted: seen.usage === 400 ? 'next request refused' : seen.usage,
			descriptorsStillOpen: `${stillOpen()} of ${held.length}`
		})
	);
// A relay whose poll descriptor was closed never answers: say how far the stream got, and end.
setTimeout(() => (said(), process.exit(0)), 5000);

const answer = await ask([first]);
setTimeout(() => Bun.gc(true), 250);
const text = new TextDecoder();
for await (const bytes of answer.body!) seen.stream += text.decode(bytes, { stream: true });
// The usage the stream reported fills the context: a relay that counted it refuses the next request.
seen.usage = await ask([first, { role: 'user', content: 'More.' }]).then(
	(response) => response.status,
	(error: Error) => `no relay: ${error.name}`
);
said();
process.exit(0);
