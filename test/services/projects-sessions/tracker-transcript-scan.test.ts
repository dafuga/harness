import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { expect, test, vi } from 'vitest';
import { trackerTranscriptMatches } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTranscriptPatterns';
import { measureWorkload } from '../../support/measureWorkload';
import { withTranscriptScanner } from '../../support/trackerTranscriptScanner';
import type { TranscriptScanner } from '../../support/trackerTranscriptScanner.types';

// macOS can give a volume a new device number at a reboot.
const device = vi.hoisted(() => ({ renumbered: 0 }));
vi.mock('node:fs/promises', async (importOriginal) => {
	const real = await importOriginal<typeof FsPromises>();
	const open = async (...input: Parameters<typeof real.open>) => {
		const file = await real.open(...input);
		const stat = file.stat.bind(file);
		const renumber = async () => {
			const found = await stat();
			found.dev += device.renumbered;
			return found;
		};
		return Object.assign(file, { stat: renumber });
	};
	return { ...real, open };
});

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const base62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const githubToken = (prefix: string, body: string) => {
	let n = crc32(Buffer.from(body, 'ascii')) >>> 0;
	let check = '';
	for (let i = 0; i < 6; i++) {
		check = base62[n % 62] + check;
		n = Math.floor(n / 62);
	}
	return `${prefix}_${body}${check}`;
};

const formats = [
	['Google OAuth client secret', 'GOCSPX-' + 'A'.repeat(24)],
	['Google API key', 'AIza' + 'A'.repeat(35)],
	['Stripe API key', 'rk_live_' + 'A'.repeat(24)],
	['Stripe webhook signing secret', 'whsec_' + 'A'.repeat(32)],
	['OpenAI API key', 'sk-proj-' + 'A'.repeat(24)],
	['GitHub token', 'github_pat_' + 'A'.repeat(70)],
	['GitHub token', githubToken('ghp', 'A'.repeat(30))],
	['npm token', 'npm_' + 'A'.repeat(36)],
	['AWS access key ID', 'AKIA' + 'A'.repeat(16) + ' aws_secret_access_key=' + 'B'.repeat(40)],
	['Cloudflare API token', 'CLOUDFLARE_API_TOKEN=' + 'A'.repeat(40)],
	['Twilio credential', 'SK' + 'a'.repeat(32) + ' secret=' + 'b'.repeat(32)],
	['Private key', '-----BEGIN PRIVATE KEY-----\\n' + 'A'.repeat(24)]
];

test.each(formats)('reports a synthetic %s by type and byte only', (type, dummy) => {
	const hits = trackerTranscriptMatches(Buffer.from('😀 ' + dummy), 25);
	expect(hits).toMatchObject([{ type, byte: 30 }]);
	expect(JSON.stringify(hits).includes(dummy)).toBe(false);
});

test('ignores prefix references, Stripe publishable keys and standalone Twilio identifiers', () => {
	const text = 'GOCSPX-, sk-, ghp_, whsec_, npm_, AKIA, pk_live_' + 'a'.repeat(30);
	expect(trackerTranscriptMatches(Buffer.from(text + ' AC' + 'a'.repeat(32)), 0)).toEqual([]);
});

test('ignores AWS examples, presigned URLs, unpaired IDs, bad GitHub checksums, short Stripe and lowercase OpenAI fixtures', () => {
	const secretKey = 'aws_secret_access_key=' + 'B'.repeat(40);
	const session = 'aws_session_token=' + 'C'.repeat(40);
	const exampleAws = `AKIAIOSFODNN7EXAMPLE ${secretKey}`;
	const presigned = `https://bucket.s3.amazonaws.com/f?AWSAccessKeyId=ASIA${'D'.repeat(16)}&${secretKey}&${session}`;
	const unpaired = `AKIA${'E'.repeat(16)}\nASIA${'F'.repeat(16)} ${secretKey}`;
	const badGithub = 'ghs_' + 'A'.repeat(36);
	const shortStripe = `sk_live_${'A'.repeat(20)} whsec_${'A'.repeat(24)}`;
	const lowercaseOpenAi = 'sk-proj-unit-test-fixture-value-here';
	const text = [exampleAws, presigned, unpaired, badGithub, shortStripe, lowercaseOpenAi].join(
		'\n'
	);
	expect(trackerTranscriptMatches(Buffer.from(text), 0)).toEqual([]);

	const pairedAsia = `ASIA${'G'.repeat(16)} ${secretKey} ${session}`;
	expect(trackerTranscriptMatches(Buffer.from(pairedAsia), 10)).toMatchObject([
		{ type: 'AWS access key ID', byte: 10 }
	]);
});

test('skips a published sample and returns each other distinct value once', () => {
	const [sample, real, other] = ['S', 'R', 'T'].map((letter) => 'sk_test_' + letter.repeat(24));
	const text = [real, sample, other, real, sample].join(' ');
	const hits = trackerTranscriptMatches(Buffer.from(text), 0, new Set([digest(sample)]));
	const type = 'Stripe API key';
	expect(hits).toEqual([
		{ type, byte: text.indexOf(other), digest: digest(other) },
		{ type, byte: text.lastIndexOf(real), digest: digest(real) }
	]);
});

const awaitingReview = 'awaiting Chief of Staff review';
const secret = formats[0][1];
const another = secret.replaceAll('A', 'B');

test('watchdog flags the launched item and reopens a closed rotation on a new value', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'redacted-transcript-watchdog',
		() =>
			withTranscriptScanner(async (scanner) => {
				const rotation = await proveFirstExposure(scanner);
				await scanner.done(rotation);
				await scanner.tick();
				expect(await scanner.item(rotation)).toMatchObject({ status: 'done' });
				expect(scanner.alerts()).toHaveLength(0);
				// The new value sits before a repeat of the answered one, in the same read.
				scanner.write(another + ' ' + secret);
				await scanner.tick();
				expect(scanner.alerts()).toHaveLength(1);
				expect(await scanner.item(rotation)).toMatchObject({
					status: 'open',
					needs_daniel: false,
					review_status: awaitingReview
				});
				expectNoValue(scanner, another);
			})
	));

test.each([
	['the same value is written again', 0],
	['a reboot renumbers the device', 1]
])('an answered exposure stays answered when %s', (_, renumbered) =>
	withTranscriptScanner(async (scanner) => {
		const rotation = await proveFirstExposure(scanner);
		await scanner.done(rotation);
		try {
			device.renumbered = renumbered;
			if (!renumbered) scanner.write(secret);
			scanner.restart();
			await scanner.tick();
			await scanner.tick();
			expect(await scanner.items()).toHaveLength(2);
			expect(await scanner.item(rotation)).toMatchObject({ status: 'done' });
			expect(scanner.alerts()).toHaveLength(0);
		} finally {
			device.renumbered = 0;
		}
	})
);

test('records the previous release saved under another device number are carried over', () =>
	withTranscriptScanner(async (scanner) => {
		scanner.write(secret);
		const rotation = saveDeviceKeyedRecords(scanner);
		await scanner.tick();
		expect(await scanner.items()).toHaveLength(1);
		scanner.write(secret);
		await scanner.tick();
		expect(await scanner.items()).toHaveLength(1);
		expect(await scanner.item(rotation)).toMatchObject({ status: 'done' });
		expect(scanner.alerts()).toHaveLength(0);
		scanner.write(another);
		await scanner.tick();
		expect(await scanner.items()).toHaveLength(2);
	}));

/** The on-disk records of the release before this one, for a fully read and answered transcript. */
function saveDeviceKeyedRecords({ log, runtime }: TranscriptScanner) {
	const { dev, ino, size } = statSync(log);
	const identity = digest(JSON.stringify([log, dev + 1, ino]));
	const event = digest(identity + ':' + formats[0][0]);
	const itemId = event.slice(0, 10);
	const fields = { title: 'Rotate exposed Fixture', kind: 'task', status: 'done' };
	runtime().store.appendLocal({ itemId, fields });
	runtime().store.writeMeta({
		['tracker_secret_scan:' + identity]: String(size),
		['tracker_secret_report:' + event]: String(readFileSync(log).indexOf(secret))
	});
	return itemId;
}

function expectNoValue({ runtime }: TranscriptScanner, value: string) {
	// Test the actual durable operation journal, including Tracker notes and flags.
	expect(JSON.stringify(runtime().store.opsSince(0, 100)).includes(value)).toBe(false);
}

/** One launched session prints a secret: the source is flagged and a rotation item is made. */
async function proveFirstExposure(scanner: TranscriptScanner) {
	const itemId = 'abc123def4';
	const fields = { title: 'Fixture', kind: 'task', status: 'open' };
	scanner.runtime().store.appendLocal({ itemId, fields });
	expect(await scanner.runtime().watchdog!.inspect(null, scanner.signal)).toMatchObject({
		available: false,
		sessions: [],
		recovery: []
	});
	const meta = JSON.stringify({ type: 'session_meta', instructions: 'x'.repeat(180_000) });
	const brief = `Read your brief at /fixture/brief.md and do that work. Your tracker item is ${itemId}.`;
	const header = `${meta}\n${JSON.stringify({ prompt: brief })}\n`;
	const reasoningStart =
		'{"type":"response_item","payload":{"type":"reasoning","encrypted_content":"';
	// Put the key-shaped fragment at the start of the third read's overlap.
	const fragmentStart = 2 * (128 * 1024 - 1024);
	const blobPrefix = 'A'.repeat(fragmentStart - Buffer.byteLength(header + reasoningStart) - 1);
	const fragment = 'sk-' + 'B'.repeat(24);
	writeFileSync(scanner.log, `${header}${reasoningStart}${blobPrefix}-${fragment}"}}\n`);
	scanner.write('x'.repeat(2048));
	await scanner.tick();
	await scanner.tick();
	expect(scanner.alerts()).toHaveLength(0);
	await scanner.tick();
	expect(scanner.alerts()).toHaveLength(0);
	expect(await scanner.items()).toHaveLength(1);
	appendFileSync(scanner.log, JSON.stringify({ type: 'tool_output', text: secret }) + '\n');
	scanner.restart();
	await scanner.tick();
	await scanner.tick();
	const items = await scanner.items();
	expect(items).toHaveLength(2);
	// The watchdog's asks wait for Chief of Staff; nothing reaches Daniel yet.
	const held = { needs_daniel: false, question: null, review_status: awaitingReview };
	const title = expect.stringContaining('Rotate exposed Google OAuth client secret');
	expect(items).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ id: itemId, ...held }),
			expect.objectContaining({ title, ...held })
		])
	);
	expectNoValue(scanner, secret);
	expect(scanner.alerts()).toHaveLength(1);
	return items.find(({ id }) => id !== itemId)!.id;
}
