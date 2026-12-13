import type { readUiTargetApis } from './factoryRunUiTargetApis';
import { pageRoot } from './factoryUiPageSlot';

type TargetApi = ReturnType<typeof readUiTargetApis>[number];

export type MethodPath = { method: string; path: string };
export type WiringBinding = { component: string; kind?: string; prop?: string; apiRequest?: string };
export type TargetRow = { part: string; path: string; componentName: string };
export type TargetSectionContext = {
	planName?: string;
	bindings: WiringBinding[];
	pinnedEndpoints: MethodPath[];
	commit: string;
};

function formatPropsLines(
	api: TargetApi | undefined,
	planned: WiringBinding[],
	isShell: boolean
): string[] {
	if (api) {
		const required = api.props.filter((p) => !p.optional).map((p) => p.name);
		const propsBlock = api.props.length
			? 'Props:\n' +
				api.props
					.map((p) => `- ${p.name}: ${p.type} (${p.optional ? 'optional' : 'required'})`)
					.join('\n')
			: 'Props: none';
		const decl = 'declaration' in api && api.declaration ? [`Pinned declaration to preserve (add static defaults for required props): ${api.declaration}`] : [];
		return [propsBlock, `Required props: ${required.length ? required.join(', ') : 'none'}`, ...decl];
	}
	const plannedNonRoute = planned.filter((b) => b.kind !== 'route' && typeof b.prop === 'string' && b.prop);
	if (plannedNonRoute.length) {
		const names = [...new Set(plannedNonRoute.map((b) => b.prop!))];
		if (isShell) for (const name of ['children', 'pathname']) if (!names.includes(name)) names.push(name);
		const lines = names.map((name) => {
			const kind = plannedNonRoute.find((b) => b.prop === name)?.kind;
			return `- ${name}: ${kind === 'action' ? '() => void' : 'unknown'} (required)`;
		});
		return ['Props:\n' + lines.join('\n'), `Required props: ${names.join(', ')}`];
	}
	return ['Props: new file (not in pinned commit)', 'Required props: none'];
}

function formatSlotsLine(
	row: TargetRow,
	api: TargetApi | undefined,
	planName: string | undefined
): string {
	const slots = (api?.props ?? [])
		.filter((p) => /\bSnippet\b/.test(p.type))
		.map((p) => `${p.name} (${p.optional ? 'optional' : 'required'} Snippet)`);
	if (planName && pageRoot(planName, row.path)) {
		slots.push('page-slot ([data-page-slot] in HubPagesShell)');
	}
	if (row.componentName.endsWith('Shell') && !slots.some((s) => s.startsWith('children '))) {
		slots.push('children (shell content slot)');
	}
	return `Planned slots: ${slots.length ? slots.join(', ') : 'none'}`;
}

function formatEndpointsTable(
	targetPath: string,
	bindings: WiringBinding[],
	pinnedEndpoints: MethodPath[]
): string {
	const pairs = new Map<string, MethodPath>();
	for (const b of bindings) {
		if (b.component !== targetPath || !b.apiRequest) continue;
		const m = /^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)$/.exec(b.apiRequest.trim());
		if (m) pairs.set(`${m[1]} ${m[2]}`, { method: m[1], path: m[2] });
	}
	for (const ep of pinnedEndpoints) pairs.set(`${ep.method} ${ep.path}`, ep);
	const sorted = [...pairs.values()].sort(
		(a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
	);
	return sorted.length
		? 'Method and path table:\n| Method | Path |\n| --- | --- |\n' +
				sorted.map((e) => `| ${e.method} | ${e.path} |`).join('\n')
		: 'Method and path table: none';
}

/** Format a reused read-only catalog component's exact props as context (not a code target). */
export function formatReusedComponentSection(
	row: TargetRow,
	api: TargetApi | undefined,
	commit: string
): string {
	return [
		`Reused read-only catalog component (DO NOT include in ui-part-code; import and use as-is at commit ${commit}):`,
		`Target ${row.path} (part: ${row.part}, component: ${row.componentName}, commit: ${commit})`,
		...formatPropsLines(api, [], false)
	].join('\n');
}

/** Format one prepared target's props, slots and endpoint table section. */
export function formatTargetSection(
	row: TargetRow,
	api: TargetApi | undefined,
	ctx: TargetSectionContext
): string {
	return [
		`Target ${row.path} (part: ${row.part}, component: ${row.componentName}, commit: ${ctx.commit})`,
		...formatPropsLines(
			api,
			ctx.bindings.filter((b) => b.component === row.path),
			row.componentName.endsWith('Shell')
		),
		formatSlotsLine(row, api, ctx.planName),
		formatEndpointsTable(row.path, ctx.bindings, ctx.pinnedEndpoints)
	].join('\n');
}
