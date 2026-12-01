import { readFileSync } from 'node:fs';
import type { LockedRow, RowShadowResult } from './shadowTypes';

function extractPropsNames(source: string): Set<string> {
	const match = /let\s*\{([\s\S]*?)\}\s*(?::[\s\S]*?)?=\s*\$props\s*\(/.exec(source);
	if (!match) return new Set();
	const names = new Set<string>();
	for (const part of match[1].split(',')) {
		const name = part
			.trim()
			.split(/[:=\s]/)[0]
			?.trim();
		if (name && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) names.add(name);
	}
	return names;
}

function isStandaloneHelperCall(row: LockedRow): boolean {
	const call = row.call.trim();
	return !/\brender\b/i.test(call) && /^[a-zA-Z_$][a-zA-Z0-9_$.]*\s*\(/.test(call);
}

function defect(
	unitId: string,
	row: LockedRow,
	stage: RowShadowResult['stage'],
	reason: string
): RowShadowResult {
	return { unitId, caseId: row.caseId, lane: 'node', verdict: 'contract-defect', stage, reason };
}

export function detectLaneFault(
	unitId: string,
	row: LockedRow,
	componentSourcePath?: string
): RowShadowResult | null {
	if ((row.evidence?.lane ?? 'node') !== 'node') return null;
	if (!componentSourcePath || isStandaloneHelperCall(row)) return null;

	const combinedCallAssert = `${row.call} ${row.assert}`;
	if (/\b(select|input|textarea)\.value\b/i.test(combinedCallAssert)) {
		return defect(
			unitId,
			row,
			'assertion',
			'Node-lane row reads live DOM element .value, which server render cannot produce.'
		);
	}

	if (/\b(click|selectOption|type\s+into|press\s+key|focus)\b/i.test(combinedCallAssert)) {
		return defect(
			unitId,
			row,
			'action',
			'Node-lane row requires interactive browser action (click/type/focus).'
		);
	}

	if (/\b(rejects|after rejection|rejected load)\b/i.test(`${row.arrange} ${row.assert}`)) {
		return defect(
			unitId,
			row,
			'mount',
			'Node-lane component row expects rejected async {:catch} UI, which server render never draws.'
		);
	}

	const source = readFileSync(componentSourcePath, 'utf8');
	const props = extractPropsNames(source);
	const hasInternalStore = /\bconst\s+agent\s*=\s*create[A-Za-z0-9_]+Store\s*\(/.test(source);
	if (hasInternalStore && !props.has('agent') && !props.has('messages')) {
		if (/\bmessages\s*\[\s*\{|\bagent\.error\b/i.test(row.arrange)) {
			return defect(
				unitId,
				row,
				'mount',
				'Node-lane row arranges internal store state (non-empty messages or agent.error) unreachable without browser interaction.'
			);
		}
		if (/\bComposer\s+placeholder\b/i.test(combinedCallAssert) && /<Composer\b/.test(source)) {
			return defect(
				unitId,
				row,
				'action',
				'Node-lane row asserts request-mode Composer placeholder, which requires clicking a request mode in a browser.'
			);
		}
	}

	return null;
}
