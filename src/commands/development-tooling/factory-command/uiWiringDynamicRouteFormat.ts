// @harness-uid u_kw7hf3onif
const ID_PROP_RE = /^(?:id|slug|key|name|[a-z]+(?:Id|Slug|Key))$/;
const ID_FIELD_PRIORITY = ['id', 'unitId', 'itemId', 'slug', 'key'] as const;

function pickIdField(record: Record<string, unknown>, paramName?: string): string | undefined {
	if (paramName && typeof record[paramName] === 'string' && record[paramName]) return paramName;
	for (const key of ID_FIELD_PRIORITY) {
		if (typeof record[key] === 'string' && record[key]) return key;
	}
	for (const key of Object.keys(record)) {
		if (ID_PROP_RE.test(key) && typeof record[key] === 'string') return key;
	}
	return undefined;
}

function rowVarName(collectionKey: string): string {
	if (/\d$/.test(collectionKey) || /^(?:changedParts|usage|items|rows)$/i.test(collectionKey)) return 'row';
	if (collectionKey.endsWith('ies') && collectionKey.length > 3) return collectionKey.slice(0, -3) + 'y';
	if (collectionKey.endsWith('s') && collectionKey.length > 1) return collectionKey.slice(0, -1);
	return collectionKey;
}

function resolveProjectParamExpr(props: Record<string, unknown> | undefined): string {
	if (!props) return 'projectId';
	if ('projectId' in props) return 'projectId';
	const overview = props.overview as Record<string, unknown> | undefined;
	if (overview && typeof overview === 'object' && 'projectId' in overview) return 'overview.projectId';
	const project = props.project as Record<string, unknown> | undefined;
	if (project && typeof project === 'object' && 'id' in project) return 'project.id';
	if (Array.isArray(props.projects)) return 'project.id';
	return 'projectId';
}

function collectArrays(props: Record<string, unknown>): Array<[string, Record<string, unknown>]> {
	const out: Array<[string, Record<string, unknown>]> = [];
	for (const [key, val] of Object.entries(props)) {
		if (Array.isArray(val) && val[0] && typeof val[0] === 'object') {
			out.push([key, val[0] as Record<string, unknown>]);
		}
	}
	for (const [, val] of Object.entries(props)) {
		if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
		for (const [subK, subV] of Object.entries(val as Record<string, unknown>)) {
			if (Array.isArray(subV) && subV[0] && typeof subV[0] === 'object') {
				out.push([subK, subV[0] as Record<string, unknown>]);
			}
		}
	}
	return out;
}

function resolveRowParamExpr(
	paramName: string,
	props: Record<string, unknown> | undefined,
	bindingProp?: string
): string {
	if (!props) return 'row.id';
	if (paramName in props && typeof props[paramName] === 'string') return paramName;
	const stem = (bindingProp ?? '').replace(/^open/i, '').toLowerCase();
	const arrays = collectArrays(props);
	const objects = Object.entries(props).filter(
		([, val]) => Boolean(val && typeof val === 'object' && !Array.isArray(val))
	) as Array<[string, Record<string, unknown>]>;

	// 1. Exact paramName match on an array item (e.g. asks[].itemId for /needs-you/:itemId)
	for (const [key, sample] of arrays) {
		if (typeof sample[paramName] === 'string') return `${rowVarName(key)}.${paramName}`;
	}
	// 2. Stem match on array or direct card object (e.g. openConsumer -> consumers/usage, openTask -> task)
	if (stem) {
		for (const [key, sample] of arrays) {
			const lower = key.toLowerCase();
			const stemMatches =
				lower === stem ||
				lower === `${stem}s` ||
				rowVarName(lower) === stem ||
				(stem === 'consumer' && lower === 'usage');
			if (!stemMatches) continue;
			const field = pickIdField(sample, paramName);
			if (field) return `${rowVarName(key)}.${field}`;
		}
		for (const [key, sample] of objects) {
			if (key.toLowerCase() !== stem) continue;
			const field = pickIdField(sample, paramName);
			if (field) return `${key}.${field}`;
		}
	}
	// 3. First array with an id field (e.g. changedParts, parts2, factories)
	for (const [key, sample] of arrays) {
		const field = pickIdField(sample, paramName);
		if (field) return `${rowVarName(key)}.${field}`;
	}
	// 4. Direct card object with an id field (excluding wrapper objects like overview)
	for (const [key, sample] of objects) {
		if (key === 'overview') continue;
		const field = pickIdField(sample, paramName);
		if (field) return `${key}.${field}`;
	}
	return 'row.id';
}

/** Build the exact accepted Svelte `href={...}` example for a planned parameterized route. */
export function formatDynamicRouteExample(
	route: string,
	componentProps?: Record<string, unknown>,
	bindingProp?: string
): string {
	if (!route.includes('/:')) return `href="${route}"`;
	const body = route.replace(/:([A-Za-z]\w*)/g, (_m, paramName: string, offset: number) => {
		const prefix = route.slice(0, offset);
		const expr = /\/projects\/$/i.test(prefix)
			? resolveProjectParamExpr(componentProps)
			: resolveRowParamExpr(paramName, componentProps, bindingProp);
		return `\${encodeURIComponent(${expr})}`;
	});
	return `href={\`${body}\`}`;
}

export function dynamicRouteExamplesForComponent(
	plan: {
		bindings: ReadonlyArray<{ kind: string; component: string; prop: string; route?: string; step: string }>;
		states?: ReadonlyArray<{ name: string; fixtureProps?: Record<string, Record<string, unknown>> }>;
	},
	componentPath: string
): string[] {
	const populated = plan.states?.find((s) => s.name === 'populated')?.fixtureProps?.[componentPath];
	const examples: string[] = [];
	const seen = new Set<string>();
	for (const b of plan.bindings) {
		if (b.kind !== 'route' || b.component !== componentPath) continue;
		const route = b.route ?? b.step;
		if (!route.includes('/:')) continue;
		const ex = formatDynamicRouteExample(route, populated, b.prop);
		if (!seen.has(ex)) {
			seen.add(ex);
			examples.push(ex);
		}
	}
	return examples;
}
