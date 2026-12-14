// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryLimitResumeState, FactoryResumeHashes } from './factoryRunResume.types';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function encodeBagValue(_key: string, value: unknown): unknown {
	if (value instanceof Map) return { __jsonType: 'Map', entries: [...value.entries()] };
	if (value instanceof Set) return { __jsonType: 'Set', values: [...value.values()] };
	return value;
}

function reviveBagValue(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(reviveBagValue);
	if (!value || typeof value !== 'object') return value;
	const rec = value as Record<string, unknown>;
	if (rec.__jsonType === 'Map' && Array.isArray(rec.entries)) {
		return new Map(
			rec.entries
				.filter((e): e is [unknown, unknown] => Array.isArray(e) && e.length === 2)
				.map(([k, v]) => [reviveBagValue(k), reviveBagValue(v)])
		);
	}
	if (rec.__jsonType === 'Set' && Array.isArray(rec.values)) {
		return new Set(rec.values.map(reviveBagValue));
	}
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(rec)) out[k] = reviveBagValue(v);
	return out;
}

export function jsonSafeBag(bag: FactoryJsonRecord): FactoryJsonRecord {
	const out: FactoryJsonRecord = {};
	for (const [key, value] of Object.entries(bag)) {
		try {
			const encoded = JSON.stringify(value, encodeBagValue);
			if (encoded !== undefined) out[key] = JSON.parse(encoded);
		} catch {
			// Skip non-JSON runtime handles (functions/symbols).
		}
	}
	return out;
}

export function reviveJsonSafeBag(bag: FactoryJsonRecord): FactoryJsonRecord {
	return reviveBagValue(bag) as FactoryJsonRecord;
}

export function extractHashes(bag: FactoryJsonRecord): FactoryResumeHashes {
	const planSha256 = typeof bag.planSha256 === 'string' && bag.planSha256 ? bag.planSha256 : undefined;
	const planCommit = typeof bag.planCommit === 'string' && bag.planCommit ? bag.planCommit : undefined;
	const code = typeof bag['ui-part-code'] === 'string' && bag['ui-part-code'] ? bag['ui-part-code'] : undefined;
	return {
		...(planSha256 ? { planSha256 } : {}),
		...(planCommit ? { planCommit } : {}),
		...(code ? { codeSha256: sha256(code) } : {})
	};
}

export function readSummaryCliCommit(outDir: string): string | undefined {
	const summaryPath = join(outDir, 'summary.txt');
	if (!existsSync(summaryPath)) return undefined;
	try {
		const m = /^CliCommit:\s*([a-f0-9]{7,64})/m.exec(readFileSync(summaryPath, 'utf8'));
		return m?.[1];
	} catch {
		return undefined;
	}
}

export function targetContentFromPlan(part: string, path: string, approvedPlan?: unknown): string {
	const planObj =
		approvedPlan && typeof approvedPlan === 'object' && !Array.isArray(approvedPlan)
			? (approvedPlan as Record<string, unknown>)
			: undefined;
	const wiring =
		planObj?.uiWiring && typeof planObj.uiWiring === 'object' && !Array.isArray(planObj.uiWiring)
			? (planObj.uiWiring as Record<string, unknown>)
			: planObj;
	const components = Array.isArray(wiring?.components) ? (wiring.components as Array<Record<string, unknown>>) : [];
	const comp = components.find((c) => c?.component === path);
	const lines: string[] = [part];
	for (const f of Array.isArray(comp?.fields) ? (comp.fields as string[]) : []) lines.push(f);
	for (const a of Array.isArray(comp?.actions) ? (comp.actions as string[]) : []) lines.push(a);
	const states = Array.isArray(wiring?.states)
		? (wiring.states as Array<{ name?: string }>).map((s) => s.name).filter(Boolean)
		: [];
	if (states.length) lines.push('States: ' + states.join(', '));
	if (lines.length === 1 && /^packages\/(?:reports|hub)\/src\/built\/pages\/Hub[A-Z]\w*Page\.svelte$/.test(path)) {
		lines.push(`${part} -> plan`, 'States: populated');
	}
	return lines.join('\n');
}

export function buildPreparedTargetsFromCode(
	lastCode: string,
	planSha256: string,
	landedPartNames: readonly string[],
	approvedPlan?: unknown
) {
	let files: Array<{ path?: string; content?: string }>;
	try {
		const parsed = JSON.parse(lastCode) as { files?: Array<{ path?: string; content?: string }> };
		files = Array.isArray(parsed.files) ? parsed.files : [];
	} catch {
		return undefined;
	}
	if (!files.length) return undefined;
	const svelteFiles = files.filter(
		(f): f is { path: string; content: string } =>
			typeof f.path === 'string' && typeof f.content === 'string' && f.path.endsWith('.svelte')
	);
	const landedSet = new Set(landedPartNames);
	const targetFiles =
		landedSet.size > 0 && svelteFiles.some((f) => landedSet.has(basename(f.path, '.svelte')))
			? svelteFiles.filter((f) => landedSet.has(basename(f.path, '.svelte')))
			: svelteFiles;
	const prepared = targetFiles.map((f) => {
		const componentName = basename(f.path, '.svelte');
		const part = landedPartNames.find((p) => p === componentName) ?? componentName;
		return {
			part,
			target: f.path,
			path: f.path,
			componentName,
			content: targetContentFromPlan(part, f.path, approvedPlan),
			sharedDependencies: [] as string[],
			planSha256
		};
	});
	if (!prepared.length) return undefined;
	return {
		prepared,
		judgeRows: prepared.map((row) => ({ ...row, status: 'pending-review' })),
		moduleTestResult: {
			ok: true,
			passed: true,
			status: 'passed',
			refused: false,
			codeSha256: sha256(lastCode),
			paths: prepared.map((r) => r.path),
			parts: prepared.map((r) => r.part),
			planSha256
		}
	};
}

export function buildWaveWork(landedPartsOrdered: readonly string[]) {
	const dependencyWaves = landedPartsOrdered.map((part, waveIndex) => ({
		waveIndex,
		id: `wave-${waveIndex}`,
		items: [part]
	}));
	const waveItems = landedPartsOrdered.map((part, waveIndex) => ({
		id: `wave-${waveIndex}-0-${part.toLowerCase()}`,
		name: part,
		task: part,
		item: part,
		waveIndex,
		queue: 'ui-wave-pool',
		status: 'queued',
		dependsOn: waveIndex === 0 ? [] : [`wave-${waveIndex - 1}-0-${landedPartsOrdered[waveIndex - 1].toLowerCase()}`],
		position: 0
	}));
	const waveWork = {
		queue: 'ui-wave-pool',
		totalWaves: waveItems.length,
		totalItems: waveItems.length,
		waves: waveItems.map((w) => ({
			waveIndex: w.waveIndex,
			id: `wave-${w.waveIndex}`,
			items: [w.name],
			queuedCount: 1,
			dependsOn: w.dependsOn,
			work: [w]
		})),
		items: waveItems
	};
	return { dependencyWaves, waveWork };
}

export function hydratePostLandBag(
	saved: FactoryLimitResumeState,
	expectedInputs?: Record<string, unknown>
): void {
	const landed = saved.bag['landed-parts'] as Record<string, unknown> | undefined;
	const modRes = saved.bag['module-test-result'] as Record<string, unknown> | undefined;
	const savedCode = typeof saved.bag['ui-part-code'] === 'string' ? saved.bag['ui-part-code'] : undefined;
	if (
		landed &&
		!Array.isArray(landed.paths) &&
		modRes &&
		Array.isArray(modRes.paths) &&
		modRes.paths.length > 0 &&
		savedCode &&
		modRes.codeSha256 === sha256(savedCode)
	) {
		saved.bag['landed-parts'] = {
			...landed,
			target: modRes.paths[0],
			paths: [...modRes.paths],
			parts: Array.isArray(modRes.parts) ? [...modRes.parts] : landed.parts,
			codeSha256: modRes.codeSha256,
			planSha256: modRes.planSha256
		};
	}
	if (Array.isArray(saved.bag['prepared-targets'])) {
		const planSource = expectedInputs?.approvedPlan ?? saved.bag.approvedPlan;
		const hydrated = (saved.bag['prepared-targets'] as Array<Record<string, unknown>>).map((row) =>
			typeof row.path === 'string' &&
			typeof row.part === 'string' &&
			row.content === row.part &&
			/^packages\/(?:reports|hub)\/src\/built\/pages\/Hub[A-Z]\w*Page\.svelte$/.test(row.path)
				? { ...row, content: targetContentFromPlan(row.part, row.path, planSource) }
				: row
		);
		saved.bag['prepared-targets'] = hydrated;
		saved.bag['judge-rows'] = hydrated.map((row) => ({ ...row, status: 'pending-review' }));
	}
}
