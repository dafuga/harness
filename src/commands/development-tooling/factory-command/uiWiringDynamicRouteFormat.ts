// @harness-uid u_kw7hf3onif
const ID_PROP_RE = /^(?:id|slug|key|name|[a-z]+(?:Id|Slug|Key))$/;
const ID_FIELD_PRIORITY = ['id', 'unitId', 'itemId', 'slug', 'key'] as const;

function pickIdField(record: Record<string, unknown>): string | undefined {
	for (const key of ID_FIELD_PRIORITY) {
		if (typeof record[key] === 'string' && record[key]) return key;
	}
	for (const key of Object.keys(record)) {
		if (ID_PROP_RE.test(key) && typeof record[key] === 'string') return key;
	}
	return undefined;
}

function singularName(name: string): string {
	if (name.endsWith('ies') && name.length > 3) return name.slice(0, -3) + 'y';
	if (name.endsWith('s') && name.length > 1) return name.slice(0, -1);
	return name;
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

function matchEntryIdExpr(
	entries: Array<[string, unknown]>,
	stem: string,
	paramName: string,
	matchStem: boolean
): string | undefined {
	for (const [key, val] of entries) {
		const lower = key.toLowerCase();
		if (matchStem && stem && lower !== stem && lower !== `${stem}s` && singularName(lower) !== stem) continue;
		if (Array.isArray(val) && val[0] && typeof val[0] === 'object') {
			const field = pickIdField(val[0] as Record<string, unknown>);
			if (field) return `${singularName(key)}.${field}`;
		} else if (val && typeof val === 'object' && !Array.isArray(val)) {
			const field = pickIdField(val as Record<string, unknown>);
			if (field && (matchStem || key !== 'part' || paramName === 'partid')) return `${key}.${field}`;
		}
	}
	return undefined;
}

function collectNestedArrays(topEntries: Array<[string, unknown]>): Array<[string, unknown]> {
	const nested: Array<[string, unknown]> = [];
	for (const [, val] of topEntries) {
		if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
		for (const [subK, subV] of Object.entries(val as Record<string, unknown>)) {
			if (Array.isArray(subV)) nested.push([subK, subV]);
		}
	}
	return nested;
}

function resolveRowParamExpr(
	paramName: string,
	props: Record<string, unknown> | undefined,
	bindingProp?: string
): string {
	if (!props) return 'row.id';
	if (paramName in props && typeof props[paramName] === 'string') return paramName;
	const stem = (bindingProp ?? '').replace(/^open/i, '').toLowerCase();
	const topEntries = Object.entries(props);
	const nestedEntries = collectNestedArrays(topEntries);
	if (stem) {
		const hit =
			matchEntryIdExpr(topEntries, stem, paramName, true) ??
			matchEntryIdExpr(nestedEntries, stem, paramName, true);
		if (hit) return hit;
	}
	for (const [key, val] of [...topEntries, ...nestedEntries]) {
		const sample = Array.isArray(val) ? val[0] : val;
		if (sample && typeof sample === 'object' && paramName in (sample as Record<string, unknown>)) {
			return `${Array.isArray(val) ? singularName(key) : key}.${paramName}`;
		}
	}
	return (
		matchEntryIdExpr(topEntries, stem, paramName, false) ??
		matchEntryIdExpr(nestedEntries, stem, paramName, false) ??
		'row.id'
	);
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
