// @harness-uid u_kw7hf3onif
import { stripVTControlCharacters } from 'node:util';

// Exit 101 alone is inconclusive. Only fixed labels and bounded coordinates can cross this boundary.
const panicSubsystems = [
	'core',
	'exec',
	'cli',
	'app-server',
	'app-server-client',
	'codex-api',
	'codex-client',
	'state',
	'protocol',
	'auth',
	'config',
	'model-provider'
];

function panicLocation(location: string) {
	const match =
		/^(?:codex-rs\/)?([a-z-]+)\/src\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.rs:([1-9]\d{0,5}):([1-9]\d{0,4}):$/.exec(
			location
		);
	const subsystem = panicSubsystems.find((name) => name === match?.[1]);
	return match && subsystem ? ` in ${subsystem} ${Number(match[2])}:${Number(match[3])}` : '';
}

function panicKind(line: string) {
	if (/too many open files|\b(?:EMFILE|ENFILE)\b/i.test(line)) return ' (descriptor limit)';
	if (
		/failed to (?:spawn|create) (?:a |an? OS |worker )?thread|OS can.t spawn worker thread/i.test(
			line
		)
	)
		return ' (thread creation)';
	if (/resource temporarily unavailable|\bEAGAIN\b/i.test(line)) return ' (local resource limit)';
	if (/^byte index \d+ is not a char boundary/.test(line)) return ' (string boundary)';
	if (line.startsWith('called `Option::unwrap()` on a `None` value')) return ' (missing value)';
	if (line.startsWith('called `Result::unwrap()` on an `Err` value')) return ' (failed result)';
	if (line.startsWith('index out of bounds:')) return ' (index out of bounds)';
	return '';
}

// The command adapter has already capped both pipes together at 8 MiB. Search the
// complete capture without splitting a large prompt or retaining its individual lines.
const markers =
	/^(?:thread '[^'\r\n]{1,128}'(?: \(\d{1,20}\))? )?panicked at [^\r\n]{1,2048}|^fatal runtime error: stack overflow\b/gm;

function panicFrame(line: string, next: string) {
	if (line.startsWith('fatal runtime error:')) return 'Rust panic (stack overflow)';
	const marker = 'panicked at ';
	const body = line.slice(line.indexOf(marker) + marker.length);
	const legacy = /^'(.{1,1024})', (.{1,1024}\.rs:\d+:\d+)$/.exec(body);
	if (legacy) return 'Rust panic' + panicLocation(legacy[2] + ':') + panicKind(legacy[1]);
	const modern = /^(.{1,1024}\.rs:\d+:\d+:)(?:[ \t]+(.*))?$/.exec(body);
	if (!modern) return undefined;
	return 'Rust panic' + panicLocation(modern[1]) + panicKind(modern[2] ?? next);
}

export function panicReason(stderr: string, input: string) {
	const text = stripVTControlCharacters(stderr);
	const prompt = stripVTControlCharacters(input);
	// Bound repeated prompt comparisons even for a stream of diagnostic-looking lines.
	let remaining = 32;
	for (const match of text.matchAll(markers)) {
		if (--remaining < 0) break;
		if (prompt.includes(match[0])) continue;
		const offset = match.index + match[0].length;
		const next = text
			.slice(offset, offset + 512)
			.replace(/^\r?\n/, '')
			.split(/\r?\n/, 1)[0];
		const panic = panicFrame(match[0], next);
		if (panic) return panic;
	}
	return undefined;
}
