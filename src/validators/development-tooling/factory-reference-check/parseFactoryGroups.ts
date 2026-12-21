// @harness-uid u_srmhlkz2lx
import type {
	DeclaredFactoryRef,
	FactoryGroupKind,
	FactorySide
} from '../FactoryReferenceCheckValidator.types';
import {
	classifyFactoryGroup,
	detectPlannedMarker,
	extractFactoryNames,
	isRecord,
	toStringList
} from './parseMarkers';

function resolveGroupLabel(item: Record<string, unknown>, fallback: string): string {
	if (typeof item.platform === 'string') return item.platform;
	if (typeof item.side === 'string') return item.side;
	return fallback;
}

function parseEntryObject(
	item: Record<string, unknown>,
	groupLabel: string,
	ctx: { source: string; page?: string }
): DeclaredFactoryRef | undefined {
	const rawName = typeof item.name === 'string' ? item.name : item.factory;
	if (typeof rawName !== 'string' || !/Factory$/.test(rawName.trim())) return undefined;
	const classified = classifyFactoryGroup(resolveGroupLabel(item, groupLabel));
	const note = [item.note, item.reason, item.description, item.summary]
		.filter((v): v is string => typeof v === 'string')
		.join(' ');
	const plannedReason = detectPlannedMarker(note, item.planned, item.status);
	return buildRef(rawName.trim(), classified, { ...ctx, plannedReason }, item);
}

function buildRef(
	name: string,
	classified: { side: FactorySide; group: FactoryGroupKind; platform?: string },
	ctx: { source: string; page?: string; plannedReason?: string },
	item: Record<string, unknown>
): DeclaredFactoryRef {
	return {
		name,
		side: classified.side,
		group: classified.group,
		...(classified.platform ? { platform: classified.platform } : {}),
		planned: Boolean(ctx.plannedReason),
		...(ctx.plannedReason ? { plannedReason: ctx.plannedReason } : {}),
		source: ctx.source,
		...(ctx.page ? { page: ctx.page } : {}),
		...(Array.isArray(item.inputs) ? { inputs: toStringList(item.inputs) } : {}),
		...(Array.isArray(item.outputs) ? { outputs: toStringList(item.outputs) } : {}),
		...(Array.isArray(item.modules) ? { modules: toStringList(item.modules) } : {})
	};
}

/** Parses one factory entry (object or text line with optional planned marker). */
export function parseFactoryEntry(
	entry: unknown,
	groupLabel: string,
	ctx: { source: string; page?: string }
): DeclaredFactoryRef[] {
	if (isRecord(entry)) {
		const parsed = parseEntryObject(entry, groupLabel, ctx);
		return parsed ? [parsed] : [];
	}
	if (typeof entry !== 'string') return [];
	const classified = classifyFactoryGroup(groupLabel);
	const plannedReason = detectPlannedMarker(entry);
	return extractFactoryNames(entry).map((name) => ({
		name,
		side: classified.side,
		group: classified.group,
		...(classified.platform ? { platform: classified.platform } : {}),
		planned: Boolean(plannedReason),
		...(plannedReason ? { plannedReason } : {}),
		source: ctx.source,
		...(ctx.page ? { page: ctx.page } : {})
	}));
}

/** Parses grouped Factories used maps (shared / per-platform / server Cloudflare). */
export function parseGroupedFactoryMap(
	raw: unknown,
	ctx: { source: string; page?: string },
	defaultGroup = 'shared'
): DeclaredFactoryRef[] {
	if (Array.isArray(raw)) {
		return raw.flatMap((entry) => parseFactoryEntry(entry, defaultGroup, ctx));
	}
	if (!isRecord(raw)) return [];
	const refs: DeclaredFactoryRef[] = [];
	for (const [key, value] of Object.entries(raw)) {
		refs.push(...parseGroupEntry(key, value, ctx, defaultGroup));
	}
	return refs;
}

function parseGroupEntry(
	key: string,
	value: unknown,
	ctx: { source: string; page?: string },
	defaultGroup: string
): DeclaredFactoryRef[] {
	const lower = key.toLowerCase();
	if (lower === 'platforms' || lower === 'perplatform' || lower === 'per-platform') {
		return parseGroupedFactoryMap(value, ctx, 'platform');
	}
	if (isRecord(value) && !('name' in value) && !('factory' in value)) {
		return parseGroupedFactoryMap(value, ctx, `${defaultGroup} ${key}`);
	}
	if (Array.isArray(value)) {
		return value.flatMap((item) => parseFactoryEntry(item, key, ctx));
	}
	return parseFactoryEntry(value, key, ctx);
}
