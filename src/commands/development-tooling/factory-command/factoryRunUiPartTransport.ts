// @harness-uid u_transport_ui_part
// Secure deterministic primary -> remote-builder transport for the host-gated
// real runUiPartTester. Only pinned hosts, fixed argv templates and strictly
// validated tokens cross the wire; the remote runner is a fixed checked-in
// path owned by the livepart wiring. Dry-run = build a plan and inspect it;
// nothing here spawns a process unless a caller injects a runner.
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
	resolveUiPartTransportHost,
	staticUiPartHostDefault
} from './factoryRunUiPartHost';
import type {
	UiPartLockedFile,
	UiPartTransportFile,
	UiPartTransportInput,
	UiPartTransportManifest,
	UiPartTransportPreparedRow
} from './factoryRunUiPartTransport.types';
import { companionOwnerSveltePath } from './uiComponentCompanions';

export const UI_PART_TRANSPORT_HOST = staticUiPartHostDefault();
export const UI_PART_REMOTE_RUNNER =
	'src/commands/development-tooling/factory-command/factoryRunUiPartRemote.ts';
export const UI_PART_REMOTE_STAGE_ROOT = '.cache/harness-ui-part-transport';
export const UI_PART_DEFAULT_REMOTE_REPO_DIR = 'projects/harness';

const code = 'UI_PART_TRANSPORT_FAILED';
export const uiPartTransportDigest = /^[a-f0-9]{64}$/;
const digest = uiPartTransportDigest;
const sveltePath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/;
const companionTypesPath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.types\.ts$/;
const partToken = /^[A-Za-z][\w-]*$/;
const secretPatterns = [
	/META_API_KEY/,
	/api[_-]?key\s*[:=]/i,
	/bearer\s+[A-Za-z0-9._-]{12,}/i,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/,
	/\bsk-[A-Za-z0-9]{16,}\b/
];

export function uiPartTransportFail(reason: string): never {
	throw Object.assign(new Error(reason), { code });
}

export function requireUiPartTransport(condition: unknown, reason: string): asserts condition {
	if (!condition) uiPartTransportFail(reason);
}
const fail = uiPartTransportFail;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

export const uiPartTransportSha256 = (bytes: string | Buffer) =>
	createHash('sha256').update(bytes).digest('hex');
const sha256 = uiPartTransportSha256;
export const uiPartTransportQuoted = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;
export const isUiPartTransportRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const nonempty = (value: unknown): value is string => typeof value === 'string' && /\S/.test(value);

function checkRow(row: unknown): UiPartTransportPreparedRow {
	requireTransport(isRecord(row), 'Prepared row is not an object');
	const { part, target, path, componentName, content, sharedDependencies, planSha256 } = row;
	requireTransport(
		nonempty(part) &&
			nonempty(target) &&
			nonempty(path) &&
			nonempty(componentName) &&
			nonempty(content) &&
			digest.test(String(planSha256)) &&
			Array.isArray(sharedDependencies) &&
			sharedDependencies.every(nonempty),
		'Prepared row is malformed'
	);
	return row as UiPartTransportPreparedRow;
}

function parseFiles(codeText: string): { path: string; content: string }[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(codeText);
	} catch {
		fail('UI part code is not JSON');
	}
	requireTransport(isRecord(parsed) && Array.isArray(parsed['files']), 'UI part code lacks files');
	const files = (parsed['files'] as unknown[]).map((file) => {
		requireTransport(isRecord(file), 'Bundle file is not an object');
		const { path, content } = file;
		requireTransport(nonempty(path) && nonempty(content), 'Bundle file is malformed');
		return { path, content };
	});
	const sveltePaths = new Set(files.filter((f) => sveltePath.test(f.path)).map((f) => f.path));
	for (const file of files) {
		if (sveltePaths.has(file.path)) continue;
		const isCompanionTypes =
			companionTypesPath.test(file.path) &&
			sveltePaths.has(file.path.slice(0, -'.types.ts'.length) + '.svelte');
		requireTransport(isCompanionTypes, 'Invalid Svelte path');
	}
	return files;
}

type UiPartIdentity = { part: string; target: string; planCommit: string; planSha256: string };

function checkIdentity(input: UiPartTransportInput): UiPartIdentity {
	const { part, target, planCommit, planSha256 } = input;
	requireTransport(partToken.test(String(part)), 'Invalid part token');
	requireTransport(sveltePath.test(String(target)), 'Invalid target path');
	requireTransport(digest.test(String(planSha256)), 'Invalid plan digest');
	requireTransport(
		/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(String(planCommit)),
		'Invalid plan commit'
	);
	requireTransport(
		secretPatterns.every((p) => !p.test(String(part)) && !p.test(String(target))),
		'Credential-shaped token refused'
	);
	return { part, target, planCommit, planSha256 };
}

function checkPrepared(input: UiPartTransportInput, id: UiPartIdentity) {
	const raw = input['prepared-targets'];
	requireTransport(Array.isArray(raw) && raw.length > 0, 'No prepared targets');
	const prepared = raw.map(checkRow);
	const parts = new Set(prepared.map((row) => row.part));
	const selected = prepared.filter((row) => row.part === id.part && row.target === id.target);
	requireTransport(
		selected.length === 1 && parts.size === prepared.length,
		'Missing or ambiguous part'
	);
	for (const row of prepared) {
		requireTransport(row.target === row.path, 'Wrong prepared path');
		requireTransport(row.planSha256 === id.planSha256, 'Wrong plan digest');
		requireTransport(basename(row.path, '.svelte') === row.componentName, 'Wrong component');
	}
	return { prepared, parts, selected: selected[0] };
}

function checkModuleProof(
	input: UiPartTransportInput,
	prepared: UiPartTransportPreparedRow[],
	parts: Set<string>,
	codeSha256: string
) {
	const proof = input['module-test-result'];
	requireTransport(isRecord(proof), 'Missing module test result');
	requireTransport(proof['ok'] === true && proof['passed'] === true, 'Module tests did not pass');
	requireTransport(proof['codeSha256'] === codeSha256, 'Wrong code digest');
	const scope: Record<string, unknown> = {
		paths: [...new Set(prepared.map((row) => row.path))],
		parts: [...parts],
		planSha256: input.planSha256
	};
	for (const [key, value] of Object.entries(scope))
		requireTransport(
			!(key in proof) || isDeepStrictEqual(proof[key], value),
			'Wrong module ' + key
		);
}

function checkLockedFiles(raw: unknown): { map: Map<string, UiPartLockedFile>; digest?: string } {
	const map = new Map<string, UiPartLockedFile>();
	if (raw === undefined) return { map };
	requireTransport(Array.isArray(raw) && raw.length > 0, 'Invalid lockedFiles');
	for (const entry of raw) {
		requireTransport(isRecord(entry), 'Invalid lockedFiles');
		const path = entry['path'];
		const content = entry['content'];
		const digest = entry['sha256'];
		requireTransport(
			nonempty(path) && !map.has(path) && typeof content === 'string' && content.length > 0 && nonempty(digest),
			'Invalid lockedFiles'
		);
		requireTransport(
			secretPatterns.every((p) => !p.test(content)),
			'Credential-shaped lockedFiles refused'
		);
		requireTransport(sha256(content) === digest, `Locked file sha256 mismatch: ${path}`);
		map.set(path, { path, content, sha256: digest });
	}
	return { map, digest: sha256(JSON.stringify(raw)) };
}

function checkBundle(
	codeText: string,
	prepared: UiPartTransportPreparedRow[],
	lockedMap: ReadonlyMap<string, UiPartLockedFile>
): UiPartTransportFile[] {
	const files = parseFiles(codeText);
	const wanted = new Set(prepared.map((row) => row.path));
	const seen = new Set(files.map((file) => file.path));
	requireTransport(seen.size === files.length, 'Duplicate bundle file');
	for (const file of files) {
		if (wanted.has(file.path) || companionOwnerSveltePath(file.path, wanted)) continue;
		const locked = lockedMap.get(file.path);
		requireTransport(Boolean(locked), 'Unexpected bundle file');
		requireTransport(
			file.content === locked!.content,
			`Locked building block modified in bundle: ${file.path}`
		);
	}
	for (const path of wanted) requireTransport(seen.has(path), 'Missing bundle file');
	const byPath = new Map(files.map((file) => [file.path, file.content]));
	const extras = files
		.filter((file) => !wanted.has(file.path))
		.sort((a, b) => a.path.localeCompare(b.path));
	return [
		...prepared.map((row) => {
			const content = byPath.get(row.path)!;
			return { path: row.path, sha256: sha256(content), bytes: Buffer.byteLength(content) };
		}),
		...extras.map((file) => ({
			path: file.path,
			sha256: sha256(file.content),
			bytes: Buffer.byteLength(file.content)
		}))
	];
}

function boundTextDigest(value: unknown, label: string): string | undefined {
	if (value === undefined) return undefined;
	requireTransport(nonempty(value), `Invalid ${label}`);
	requireTransport(
		secretPatterns.every((p) => !p.test(value)),
		`Credential-shaped ${label} refused`
	);
	return sha256(value);
}

function checkStateBatch(raw: unknown): string | undefined {
	if (raw === undefined) return undefined;
	requireTransport(Array.isArray(raw) && raw.length > 0, 'Invalid stateBatch');
	const seen = new Set<string>();
	for (const entry of raw) {
		requireTransport(isRecord(entry), 'Invalid stateBatch');
		const state = entry['state'];
		const fixture = entry['visualFixture'];
		requireTransport(nonempty(state) && !seen.has(state), 'Invalid stateBatch');
		requireTransport(
			secretPatterns.every((p) => !p.test(state)),
			'Credential-shaped stateBatch refused'
		);
		seen.add(state);
		requireTransport(isRecord(fixture), 'Invalid stateBatch');
		let serialized = '';
		try {
			serialized = JSON.stringify(fixture);
		} catch {
			fail('Invalid stateBatch');
		}
		requireTransport(
			nonempty(serialized) && secretPatterns.every((p) => !p.test(serialized)),
			'Credential-shaped stateBatch refused'
		);
	}
	return sha256(JSON.stringify(raw));
}

function checkBoundContext(input: UiPartTransportInput) {
	let visualFixtureSha256: string | undefined;
	if (input.visualFixture !== undefined) {
		requireTransport(isRecord(input.visualFixture), 'Invalid visualFixture');
		let serialized = '';
		try {
			serialized = JSON.stringify(input.visualFixture);
		} catch {
			fail('Invalid visualFixture');
		}
		requireTransport(
			nonempty(serialized) && secretPatterns.every((p) => !p.test(serialized)),
			'Credential-shaped visualFixture refused'
		);
		visualFixtureSha256 = sha256(serialized);
	}
	const stateSha256 = boundTextDigest(input.state, 'state');
	const stateBatchSha256 = checkStateBatch(input.stateBatch);
	const projectIdSha256 = boundTextDigest(input.projectId, 'projectId');
	return {
		...(visualFixtureSha256 ? { visualFixtureSha256 } : {}),
		...(stateSha256 ? { stateSha256 } : {}),
		...(stateBatchSha256 ? { stateBatchSha256 } : {}),
		...(projectIdSha256 ? { projectIdSha256 } : {})
	};
}

/** Recompute every proof hash the tester binds, without launching anything. */
export function verifyUiPartProof(
	input: UiPartTransportInput,
	options?: { host?: string }
): UiPartTransportManifest {
	requireTransport(isRecord(input), 'Transport input is not an object');
	const { part, target, planCommit, planSha256 } = checkIdentity(input);
	const { prepared, parts, selected } = checkPrepared(input, {
		part,
		target,
		planCommit,
		planSha256
	});
	const judgeRows = input['judge-rows'];
	const expected = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	requireTransport(isDeepStrictEqual(judgeRows, expected), 'Wrong judge rows');
	const codeText = input['ui-part-code'];
	requireTransport(nonempty(codeText), 'Missing UI part code');
	requireTransport(
		secretPatterns.every((p) => !p.test(codeText)),
		'Credential-shaped code refused'
	);
	const codeSha256 = sha256(codeText);
	checkModuleProof(input, prepared, parts, codeSha256);
	const locked = checkLockedFiles(input.lockedFiles);
	const index = prepared.indexOf(selected);
	return {
		version: 1,
		host: options?.host ?? resolveUiPartTransportHost(),
		runId: 'part-' + codeSha256.slice(0, 12),
		part,
		target,
		planCommit,
		planSha256,
		codeSha256,
		rowSha256: sha256(JSON.stringify(judgeRows[index])),
		...checkBoundContext(input),
		...(locked.digest ? { lockedFilesSha256: locked.digest } : {}),
		files: checkBundle(codeText, prepared, locked.map)
	};
}
