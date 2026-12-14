import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { compile } from 'svelte/compiler';
import { verifyUi } from './uiWiringSource';
import { uiColorTokenIssues } from './uiColorTokenCheck';
import { uiProps } from './factoryUiProps';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { buildSignedVisualFixture } from './factoryRunUiVisualFixture';
import { validateUiBuildRequestShape } from './factoryRunUiTargets';

export type PinPreflightResult = {
	page: string;
	ok: boolean;
	issues: string[];
	files: string[];
};

type PlanBinding = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
};

type PlanState = {
	name: string;
	notApplicable?: boolean;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: unknown;
};

type PlanShape = {
	target: string;
	kind?: 'page' | 'component';
	issues: string[];
	bindings: PlanBinding[];
	states: PlanState[];
	design?: Array<{ viewport: string; html: string; css?: string }>;
};

function inferTsType(values: unknown[], depth = 0): string {
	const hasNull = values.some((v) => v === null);
	const nonNull = values.filter((v) => v !== null && v !== undefined);
	if (!nonNull.length) return hasNull ? 'string | null' : 'string';
	const suffix = hasNull ? ' | null' : '';
	if (nonNull.every((v) => typeof v === 'string')) return 'string' + suffix;
	if (nonNull.every((v) => typeof v === 'number')) return 'number' + suffix;
	if (nonNull.every((v) => typeof v === 'boolean')) return 'boolean' + suffix;
	if (nonNull.every((v) => Array.isArray(v))) {
		const elems = nonNull.flatMap((v) => v as unknown[]);
		if (!elems.length) return 'Array<{ id?: string; name?: string; title?: string }>' + suffix;
		if (depth >= 4) return 'Array<string>' + suffix;
		return `Array<${inferTsType(elems, depth + 1)}>` + suffix;
	}
	if (nonNull.every((v) => typeof v === 'object' && !Array.isArray(v))) {
		if (depth >= 4) return '{ id?: string; name?: string }' + suffix;
		const keyMap = new Map<string, unknown[]>();
		for (const obj of nonNull as Array<Record<string, unknown>>) {
			for (const [k, v] of Object.entries(obj)) {
				const arr = keyMap.get(k) ?? [];
				arr.push(v);
				keyMap.set(k, arr);
			}
		}
		if (!keyMap.size) return '{ id?: string }' + suffix;
		const fields = [...keyMap.entries()]
			.filter(([k]) => /^[A-Za-z_$][\w$]*$/.test(k))
			.map(([k, vals]) => {
				const optional = nonNull.some((o) => !(k in (o as Record<string, unknown>))) ? '?' : '';
				return `${k}${optional}: ${inferTsType(vals, depth + 1)}`;
			});
		return `{ ${fields.join('; ')} }` + suffix;
	}
	return 'string' + suffix;
}

function designClasses(plan: PlanShape): string[] {
	const html = plan.design?.[0]?.html ?? '';
	const out: string[] = [];
	const seen = new Set<string>();
	for (const m of html.matchAll(/\bclass=["']([^"']+)["']/g)) {
		for (const cls of m[1].split(/\s+/).filter(Boolean)) {
			if (/^[A-Za-z_-][A-Za-z0-9_-]*$/.test(cls) && !seen.has(cls)) {
				seen.add(cls);
				out.push(cls);
			}
		}
		if (out.length >= 6) break;
	}
	return out;
}

function relativeImport(fromPath: string, toPath: string): string {
	let rel = relative(dirname(fromPath), toPath).replace(/\\/g, '/');
	if (!rel.startsWith('.')) rel = './' + rel;
	return rel;
}

function expandRouteHref(route: string, projectIdExpr: string, itemIdExpr: string): string {
	if (!/:[A-Za-z]\w*/.test(route)) return `"${route}"`;
	let paramIdx = 0;
	const replaced = route.replace(/:([A-Za-z]\w*)/g, (_m, name: string) => {
		const isProjectParam =
			name === 'projectId' || (paramIdx === 0 && route.startsWith('/projects/:'));
		paramIdx += 1;
		const expr = isProjectParam ? projectIdExpr : itemIdExpr;
		return `\${encodeURIComponent(${expr})}`;
	});
	return `{\`${replaced}\`}`;
}

function isArrayFixture(values: unknown[]): boolean {
	return values.some((v) => Array.isArray(v));
}

function isObjectFixture(values: unknown[]): boolean {
	return values.some((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}

function firstArrayRecord(values: unknown[]): Record<string, unknown> | undefined {
	for (const v of values) {
		if (Array.isArray(v)) {
			const hit = v.find((x) => x && typeof x === 'object' && !Array.isArray(x));
			if (hit) return hit as Record<string, unknown>;
		}
	}
	return undefined;
}

function firstObjectRecord(values: unknown[]): Record<string, unknown> | undefined {
	for (const v of values) {
		if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
	}
	return undefined;
}

function renderRecordFields(varName: string, rec: Record<string, unknown>, usesTimeLabel: { value: boolean }): string {
	const lines: string[] = [];
	for (const [k, v] of Object.entries(rec)) {
		if (!/^[A-Za-z_$][\w$]*$/.test(k)) continue;
		if (typeof v === 'string' && /At$/.test(k)) {
			usesTimeLabel.value = true;
			lines.push(`<span>{${varName}.${k} ? timeLabel(${varName}.${k}) : ''}</span>`);
		} else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
			lines.push(`<span>{${varName}.${k}}</span>`);
		}
	}
	return lines.slice(0, 4).join('\n\t\t\t');
}

export function synthesizeCanonicalSvelteBundle(
	plan: PlanShape,
	options: { reusedPaths?: ReadonlySet<string> } = {}
): { files: Array<{ path: string; content: string }> } {
	const reused = options.reusedPaths ?? new Set<string>();
	const byComponent = new Map<string, PlanBinding[]>();
	for (const b of plan.bindings) {
		const list = byComponent.get(b.component) ?? [];
		list.push(b);
		byComponent.set(b.component, list);
	}
	const applicableStates = plan.states.filter((s) => !s.notApplicable);
	const hasReach = applicableStates.some((s) => Boolean(s.reach));
	const allComponentPaths = [...byComponent.keys()];
	const pagePath =
		allComponentPaths.find((p) => p.includes('/pages/') || /Page\.svelte$/i.test(p)) ??
		allComponentPaths[0];
	const isShell = plan.target === 'HubPagesShell';
	const isExplorer = /^Project(?:Parts|Pages|Components|Factories|PageDetail|ComponentDetail|FactoryDetail)$/.test(
		plan.target
	);
	const isOverview = plan.target === 'ProjectParts';
	const classes = designClasses(plan);

	const fixtureValuesFor = (compPath: string, prop: string): unknown[] =>
		applicableStates
			.map((s) => s.fixtureProps?.[compPath]?.[prop])
			.filter((v) => v !== undefined);

	const files: Array<{ path: string; content: string }> = [];
	for (const compPath of allComponentPaths) {
		if (reused.has(compPath)) continue;
		const bindings = byComponent.get(compPath) ?? [];
		const partName = basename(compPath, '.svelte');
		const isPage = compPath === pagePath && plan.kind !== 'component' && !isShell;
		const usesTimeLabel = { value: false };

		const propTypes = new Map<string, string>();
		const fieldProps: string[] = [];
		const actionProps: string[] = [];
		const uiLocalActions: string[] = [];
		const uiLocalFields: string[] = [];
		const routeBindings = bindings.filter((b) => b.kind === 'route');

		for (const b of bindings) {
			if (b.kind === 'route' || !/^[A-Za-z_$][\w$]*$/.test(b.prop)) continue;
			if (b.kind === 'action') {
				if (b.factory === 'ui-local') {
					uiLocalActions.push(b.prop);
					if (!propTypes.has(b.prop)) propTypes.set(b.prop, '() => void');
				} else {
					actionProps.push(b.prop);
					if (!propTypes.has(b.prop)) propTypes.set(b.prop, '() => void');
				}
			} else if (b.kind === 'field') {
				if (b.factory === 'ui-local') {
					uiLocalFields.push(b.prop);
				} else {
					fieldProps.push(b.prop);
				}
				const vals = fixtureValuesFor(compPath, b.prop);
				if (!propTypes.has(b.prop)) propTypes.set(b.prop, inferTsType(vals));
			}
		}
		for (const st of applicableStates) {
			const fp = st.fixtureProps?.[compPath];
			if (!fp) continue;
			for (const k of Object.keys(fp)) {
				if (!/^[A-Za-z_$][\w$]*$/.test(k)) continue;
				if (!propTypes.has(k)) {
					propTypes.set(k, inferTsType(fixtureValuesFor(compPath, k)));
					fieldProps.push(k);
				}
			}
		}
		const childPaths = isPage ? allComponentPaths.filter((p) => p !== compPath) : [];
		if (isPage) {
			// Forward child component operation actions through page $props()
			for (const cp of childPaths) {
				if (basename(cp, '.svelte') === 'PageHeading') continue;
				for (const cb of byComponent.get(cp) ?? []) {
					if (cb.kind === 'action' && cb.factory !== 'ui-local' && /^[A-Za-z_$][\w$]*$/.test(cb.prop)) {
						if (!propTypes.has(cb.prop)) propTypes.set(cb.prop, '() => void');
					}
				}
			}
		}
		if (isShell) {
			if (!propTypes.has('pathname')) propTypes.set('pathname', 'string');
			if (!propTypes.has('children')) propTypes.set('children', '() => void');
		}

		const imports: string[] = [];
		for (const cp of childPaths) {
			const childName = basename(cp, '.svelte');
			imports.push(`import ${childName} from '${relativeImport(compPath, cp)}';`);
		}

		const propDecls = [...propTypes.entries()].map(([k, t]) => `${k}?: ${t}`);
		const propNames = [...propTypes.keys()];
		const scriptLines: string[] = [];
		if (propDecls.length) {
			scriptLines.push(`let { ${propNames.join(', ')} }: { ${propDecls.join('; ')} } = $props();`);
		}
		const needsLocalState = hasReach || uiLocalActions.length > 0;
		if (needsLocalState) {
			scriptLines.push(`let localState = $state('');`);
		}

		const firstArrayProp = [...new Set(fieldProps)].find((p) => isArrayFixture(fixtureValuesFor(compPath, p)));
		const firstObjProp = [...new Set(fieldProps)].find((p) => isObjectFixture(fixtureValuesFor(compPath, p)));

		const bodyLines: string[] = [];
		if (isPage) {
			const headingPath = childPaths.find((p) => basename(p, '.svelte') === 'PageHeading');
			if (headingPath) {
				const headingTitleBinding = (byComponent.get(headingPath) ?? []).find(
					(b) => b.kind === 'field' && b.prop === 'title' && b.factory !== 'ui-local'
				);
				if (headingTitleBinding && firstObjProp) {
					const objRec = firstObjectRecord(fixtureValuesFor(compPath, firstObjProp));
					const titleKey =
						objRec && 'title' in objRec
							? 'title'
							: objRec && 'name' in objRec
								? 'name'
								: objRec && 'question' in objRec
									? 'question'
									: 'id';
					bodyLines.push(`<PageHeading title={${firstObjProp}?.${titleKey} ?? "${plan.target}"} />`);
				} else {
					bodyLines.push(`<PageHeading title="${plan.target}" />`);
				}
			} else {
				bodyLines.push(`<h1>${plan.target}</h1>`);
			}
		}

		// Render Explorer breadcrumbs cleanly (never projectId as text)
		const crumbRoutes = isExplorer ? routeBindings.filter((r) => /ex-crumb/.test(r.selector)) : [];
		const nonCrumbRoutes = isExplorer
			? routeBindings.filter((r) => !/ex-crumb/.test(r.selector))
			: routeBindings;
		const firstObjRec = firstObjProp ? firstObjectRecord(fixtureValuesFor(compPath, firstObjProp)) : undefined;
		const projectIdExpr = propTypes.has('projectId')
			? 'projectId'
			: propTypes.has('overview')
				? 'overview.projectId'
				: propTypes.has('part')
					? 'part.projectId'
					: firstObjProp && firstObjRec && 'projectId' in firstObjRec
						? `${firstObjProp}.projectId`
						: firstObjProp
							? `${firstObjProp}.id`
							: firstArrayProp
								? `${firstArrayProp}[0].projectId`
								: 'projectId';
		const itemIdSource = firstObjProp ? `${firstObjProp}.id` : 'id';

		if (crumbRoutes.length) {
			const hasOverview = propTypes.has('overview');
			const hasPart = propTypes.has('part');
			const nameExpr = hasOverview
				? "overview?.projectName || 'Project'"
				: hasPart
					? "part?.projectName || 'Project'"
					: "'Project'";
			const links = crumbRoutes.map((r, idx) => {
				const route = r.route ?? r.step;
				const href = expandRouteHref(route, projectIdExpr, itemIdSource);
				const label = idx === 1 ? `{${nameExpr}}` : r.label || 'Link';
				return `<a href=${href}>${label}</a>`;
			});
			bodyLines.push(`<nav class="ex-crumb" aria-label="Breadcrumb">${links.join('')}</nav>`);
		}

		// Non-reused non-PageHeading child components on page
		const cardChildren = childPaths.filter((p) => basename(p, '.svelte') !== 'PageHeading');
		if (!firstArrayProp && cardChildren.length) {
			for (const cp of cardChildren) {
				const childName = basename(cp, '.svelte');
				const childFields = (byComponent.get(cp) ?? []).filter((b) => b.kind === 'field');
				const childActions = (byComponent.get(cp) ?? []).filter((b) => b.kind === 'action');
				const passAttrs: string[] = [];
				if (firstObjProp && childFields[0]?.prop) passAttrs.push(`${childFields[0].prop}={${firstObjProp}}`);
				for (const ca of childActions) {
					if (propTypes.has(ca.prop)) passAttrs.push(`${ca.prop}={${ca.prop}}`);
				}
				bodyLines.push(`<${childName} ${passAttrs.join(' ')} />`);
			}
		}
		if (firstArrayProp) {
			const sampleRow = firstArrayRecord(fixtureValuesFor(compPath, firstArrayProp));
			const rowIdExpr = sampleRow && 'id' in sampleRow ? 'row.id' : 'row.projectId';
			const rowProjExpr =
				propTypes.has('projectId')
					? 'projectId'
					: sampleRow && 'projectId' in sampleRow
						? 'row.projectId'
						: projectIdExpr;
			const inner: string[] = [];
			if (cardChildren.length) {
				for (const cp of cardChildren) {
					const childName = basename(cp, '.svelte');
					const childFields = (byComponent.get(cp) ?? []).filter((b) => b.kind === 'field');
					const childActions = (byComponent.get(cp) ?? []).filter((b) => b.kind === 'action');
					const passAttrs: string[] = [];
					const primaryField = childFields[0]?.prop;
					if (primaryField) passAttrs.push(`${primaryField}={row}`);
					for (const ca of childActions) {
						if (propTypes.has(ca.prop)) passAttrs.push(`${ca.prop}={${ca.prop}}`);
					}
					inner.push(`<${childName} ${passAttrs.join(' ')} />`);
				}
			} else if (sampleRow) {
				inner.push(`<div>${renderRecordFields('row', sampleRow, usesTimeLabel)}</div>`);
			} else {
				inner.push(`<div>{String(row)}</div>`);
			}
			for (const r of nonCrumbRoutes.filter((x) => /:[A-Za-z]\w*/.test(x.route ?? x.step))) {
				const route = r.route ?? r.step;
				inner.push(`<a href=${expandRouteHref(route, rowProjExpr, rowIdExpr)}>${r.label || 'Open'}</a>`);
			}
			bodyLines.push(
				`<div data-field="${firstArrayProp}">{#each ${firstArrayProp} as row}${inner.join('\n')}{/each}</div>`
			);
		}

		for (const fp of [...new Set([...fieldProps, ...uiLocalFields])]) {
			if (fp === firstArrayProp) continue;
			const vals = fixtureValuesFor(compPath, fp);
			if (isArrayFixture(vals)) {
				const rec = firstArrayRecord(vals);
				const inner = rec ? renderRecordFields('item', rec, usesTimeLabel) : '{String(item)}';
				bodyLines.push(`<div data-field="${fp}">{#each ${fp} as item}<div>${inner}</div>{/each}</div>`);
			} else if (isObjectFixture(vals)) {
				const rec = firstObjectRecord(vals);
				const inner = rec ? renderRecordFields(fp, rec, usesTimeLabel) : `{${fp} ? 'loaded' : ''}`;
				bodyLines.push(`<div data-field="${fp}">{#if ${fp}}${inner}{/if}</div>`);
			} else if (/At$/.test(fp)) {
				usesTimeLabel.value = true;
				bodyLines.push(`<span data-field="${fp}">{${fp} ? timeLabel(${fp}) : ''}</span>`);
			} else {
				bodyLines.push(`<span data-field="${fp}">{${fp} ?? ''}</span>`);
			}
		}

		for (const r of nonCrumbRoutes) {
			const route = r.route ?? r.step;
			if (firstArrayProp && /:[A-Za-z]\w*/.test(route)) continue;
			if (isOverview && /:(?:partId|pageId|componentId|factoryId)\b/.test(route)) continue;
			bodyLines.push(`<a href=${expandRouteHref(route, projectIdExpr, itemIdSource)}>${r.label || 'Open'}</a>`);
		}

		for (const ap of [...new Set([...actionProps, ...uiLocalActions])]) {
			const b = bindings.find((x) => x.kind === 'action' && x.prop === ap);
			if (!b) continue;
			bodyLines.push(`<button type="button" data-action="${ap}" onclick={${ap}}>${b.label || ap}</button>`);
		}

		if (isOverview) {
			const partDetailLinks = nonCrumbRoutes
				.filter((r) => /:(?:partId|pageId|componentId|factoryId)\b/.test(r.route ?? r.step))
				.map((r) => `<a href=${expandRouteHref(r.route ?? r.step, 'overview.projectId', 'row.id')}>{row.title}</a>`)
				.join('');
			for (const kind of ['pages', 'components', 'factories'] as const) {
				bodyLines.push(
					`<section id="${kind}">{#if overview?.changedParts?.length}{#each overview.changedParts as row}${partDetailLinks}{/each}{:else}<p>No ${kind} yet</p>{/if}</section>`
				);
			}
		}
		if (isShell) {
			bodyLines.push(`<main class="content" data-pathname={pathname}>{@render children?.()}</main>`);
		}
		if (usesTimeLabel.value) {
			imports.unshift(`import { timeLabel } from '$reports/helpers/strings/formatTime';`);
		}

		const rootTag = isPage ? 'main' : 'section';
		const classAttr = classes.length ? ` class="${classes.slice(0, 3).join(' ')}"` : '';
		const css = isPage
			? `${rootTag} { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; }`
			: `${rootTag} { width: 100%; box-sizing: border-box; }`;

		const content = [
			'<script lang="ts">',
			...imports.map((l) => `\t${l}`),
			...scriptLines.map((l) => `\t${l}`),
			'</script>',
			'',
			`<${rootTag} data-part="${partName}"${classAttr}>`,
			...bodyLines.map((l) => `\t${l}`),
			`</${rootTag}>`,
			'',
			'<style>',
			`\t${css}`,
			'</style>',
			''
		].join('\n');

		files.push({ path: compPath, content });
	}
	return { files };
}

export async function runPinPreflight(params: {
	root: string;
	page: string;
	planCommit?: string;
	planSha256?: string;
	planDir?: string;
	planPath?: string;
	approvedPlan?: Record<string, unknown>;
	workDir?: string;
	reusedPaths?: ReadonlySet<string>;
	pinnedCatalogProps?: ReadonlyMap<string, ReadonlySet<string>>;
}): Promise<PinPreflightResult> {
	const planRaw = params.approvedPlan
		? (params.approvedPlan as { uiWiring?: PlanShape }).uiWiring
		: undefined;
	const plan = (planRaw ??
		(params.planPath && existsSync(params.planPath)
			? ((JSON.parse(readFileSync(params.planPath, 'utf8')) as { uiWiring?: PlanShape }).uiWiring)
			: undefined)) as PlanShape | undefined;
	if (!plan) {
		return { page: params.page, ok: false, issues: ['Missing uiWiring plan'], files: [] };
	}

	const catalogRoot = params.workDir && existsSync(params.workDir) ? params.workDir : params.root;
	const reusedPaths = new Set<string>(params.reusedPaths ?? []);
	const pinnedCatalogProps = new Map<string, Set<string>>();
	if (params.pinnedCatalogProps) {
		for (const [k, v] of params.pinnedCatalogProps) pinnedCatalogProps.set(k, new Set(v));
	}
	const isPagePlan = plan.kind !== 'component' && plan.target !== 'HubPagesShell';
	if (isPagePlan && !params.reusedPaths) {
		const compPaths = [...new Set(plan.bindings.map((b) => b.component))];
		for (const cp of compPaths) {
			if (cp.includes('/pages/') || /Page\.svelte$/i.test(cp)) continue;
			let existingSrc: string | undefined;
			if (params.planCommit && existsSync(catalogRoot)) {
				try {
					existingSrc = execFileSync('git', ['-C', catalogRoot, 'show', `${params.planCommit}:${cp}`], {
						encoding: 'utf8',
						stdio: ['ignore', 'pipe', 'ignore']
					});
				} catch {
					/* not committed at planCommit */
				}
			}
			if (!existingSrc && existsSync(join(params.root, cp))) {
				existingSrc = readFileSync(join(params.root, cp), 'utf8');
			}
			if (existingSrc) {
				reusedPaths.add(cp);
				try {
					const fields = uiProps(cp, existingSrc);
					pinnedCatalogProps.set(cp, new Set(fields.map((f) => f.name)));
				} catch {
					/* ignore */
				}
			}
		}
	}

	const bundle = synthesizeCanonicalSvelteBundle(plan, { reusedPaths });
	const bundleJson = JSON.stringify(bundle);
	const issues: string[] = [];

	if (
		params.approvedPlan &&
		('parts' in params.approvedPlan ||
			'schemaVersion' in params.approvedPlan ||
			'sections' in params.approvedPlan)
	) {
		const approvedRec = params.approvedPlan as Record<string, unknown>;
		const buildName = typeof approvedRec.name === 'string' ? approvedRec.name : params.page;
		const item =
			typeof approvedRec.item === 'string' && approvedRec.item.trim()
				? approvedRec.item
				: 'preflight';
		const planCommit =
			params.planCommit && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(params.planCommit)
				? params.planCommit
				: '0'.repeat(40);
		const planPath = params.planPath ?? `output/build-plans/${buildName}/run-1/plan.json`;
		const target =
			approvedRec.kind === 'component' || plan.kind === 'component' ? 'component' : 'page';
		issues.push(
			...validateUiBuildRequestShape({
				item,
				buildName,
				planPath,
				planSha256: params.planSha256 ?? '0'.repeat(64),
				planCommit,
				approvedPlan: approvedRec,
				targets: [target],
				plan: {
					item,
					name: buildName,
					branch: 'build/' + item,
					from: planCommit,
					target,
					parts: approvedRec.parts
				}
			})
		);
	}

	issues.push(
		...verifyUi(
			plan as Parameters<typeof verifyUi>[0],
			bundleJson,
			undefined,
			pinnedCatalogProps,
			reusedPaths
		)
	);
	issues.push(...uiColorTokenIssues(params.root, bundleJson));

	const planSha = params.planSha256 ?? '0'.repeat(64);
	for (const file of bundle.files) {
		const partName = basename(file.path, '.svelte');
		try {
			compile(file.content, { filename: file.path, modernAst: true, css: 'injected' });
		} catch (e) {
			issues.push(`Svelte compile failed (${file.path}): ${e instanceof Error ? e.message : String(e)}`);
		}
		try {
			uiProps(file.path, file.content);
		} catch (e) {
			issues.push(`Prop contract failed (${file.path}): ${e instanceof Error ? e.message : String(e)}`);
		}
		for (const st of plan.states.filter((s) => !s.notApplicable)) {
			const fp = st.fixtureProps?.[file.path];
			if (!fp) continue;
			try {
				const signed = buildSignedVisualFixture({
					part: partName,
					target: file.path,
					state: st.name,
					planSha256: planSha,
					props: fp,
					entry: st
				});
				await uiPartMount(
					{
						part: partName,
						target: file.path,
						planSha256: planSha,
						state: st.name,
						visualFixture: signed,
						approvedPlan: params.approvedPlan ?? { uiWiring: plan }
					},
					file.path,
					file.content,
					false
				);
			} catch (e) {
				issues.push(
					`Mount failed (${file.path}, state=${st.name}): ${e instanceof Error ? e.message : String(e)}`
				);
			}
		}
	}

	const deduped = [...new Set(issues)];
	return {
		page: params.page,
		ok: deduped.length === 0,
		issues: deduped,
		files: bundle.files.map((f) => f.path)
	};
}
