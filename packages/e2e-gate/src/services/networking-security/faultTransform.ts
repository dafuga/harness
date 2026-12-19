import type { JsonTransformRule } from './networkProfiles.types';

function applyPatchToObject(
	value: unknown,
	rule: JsonTransformRule
): { value: unknown; changed: boolean } {
	if (Array.isArray(value)) {
		let changed = false;
		const mapped = value.map((item) => {
			const res = applyPatchToObject(item, rule);
			if (res.changed) changed = true;
			return res.value;
		});
		return { value: mapped, changed };
	}
	if (!value || typeof value !== 'object') return { value, changed: false };
	const record = value as Record<string, unknown>;
	if (String(record[rule.matchField] ?? '') === rule.matchValue) {
		return { value: { ...record, ...rule.patch }, changed: true };
	}
	let changed = false;
	const copy: Record<string, unknown> = {};
	for (const [key, nested] of Object.entries(record)) {
		const res = applyPatchToObject(nested, rule);
		if (res.changed) changed = true;
		copy[key] = res.value;
	}
	return { value: copy, changed };
}

function transformNdjson(
	raw: string,
	rules: readonly JsonTransformRule[]
): { body: string; applied: boolean } {
	let applied = false;
	const lines = raw.split('\n').map((line) => {
		const trimmed = line.trim();
		if (!trimmed) return line;
		try {
			let parsed: unknown = JSON.parse(trimmed);
			let lineChanged = false;
			for (const rule of rules) {
				const res = applyPatchToObject(parsed, rule);
				parsed = res.value;
				if (res.changed) lineChanged = true;
			}
			if (lineChanged) {
				applied = true;
				return JSON.stringify(parsed);
			}
			return line;
		} catch {
			return line;
		}
	});
	return { body: lines.join('\n'), applied };
}

/** Apply declarative JSON/NDJSON field transforms to a response payload. */
export function applyJsonTransforms(
	raw: string,
	contentType: string,
	rules: readonly JsonTransformRule[]
): { body: string; applied: boolean } {
	if (rules.length === 0) return { body: raw, applied: false };
	if (contentType.includes('ndjson')) return transformNdjson(raw, rules);
	try {
		let parsed: unknown = JSON.parse(raw);
		let applied = false;
		for (const rule of rules) {
			const res = applyPatchToObject(parsed, rule);
			parsed = res.value;
			if (res.changed) applied = true;
		}
		return applied
			? { body: JSON.stringify(parsed), applied: true }
			: { body: raw, applied: false };
	} catch {
		return { body: raw, applied: false };
	}
}
