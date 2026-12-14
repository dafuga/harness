import { basename } from 'node:path';
import { parse, type AST } from 'svelte/compiler';
import {
	CHAT_SHARED_BLOCK_DEPS,
	CHAT_SHARED_CARD_RULES,
	isChatSharedBuildingBlock,
	isGenericChatComponent,
	type ChatSharedBlockName
} from '../../../configs/agents-providers/chatSharedPartsConfig';
import { attrLiteral, walkAst } from './uiWiringShellFieldLiterals';

export interface ChatSharedPartsCheckResult {
	issues: string[];
	warnings: string[];
}

const RAW_INPUT_BUTTON_TYPES = new Set(['button', 'submit', 'reset']);
const FORBIDDEN_BUTTON_ATOMS = new Set(['HtmlButton', 'HtmlInputButton']);
const STATUS_FIELD_RE = /^(?:status|state|badge|phase)$|status$/i;
const MEDIA_OR_INPUT_TAGS = new Set(['img', 'svg', 'picture', 'video', 'figure', 'input', 'textarea', 'select']);
const EXEMPT_SELECTOR_WORDS = /(?:avatar|photo|picture|thumb|icon|dot|indicator|mark|logo|circle|swatch|spinner|ring|input|field|search|textarea|composer)/i;
const PILL_LABEL_TAGS = new Set(['span', 'div', 'p', 'em', 'strong', 'small', 'mark', 'b', 'label']);

function parsePixelRadius(value: string): number {
	const v = value.trim().toLowerCase();
	if (v === '50%') return 50;
	const m = /^(\d+(?:\.\d+)?)(px|rem|em)$/.exec(v);
	if (!m) return 0;
	const n = Number(m[1]);
	return m[2] === 'px' ? n : n * 16;
}

function selectorInfo(rule: Record<string, unknown>): {
	names: string[];
	tags: string[];
	text: string;
} {
	const names: string[] = [];
	const tags: string[] = [];
	const parts: string[] = [];
	walkAst(rule.prelude, (n) => {
		if (n.type === 'ClassSelector' && typeof n.name === 'string') {
			names.push(n.name);
			parts.push('.' + n.name);
		} else if (n.type === 'IdSelector' && typeof n.name === 'string') {
			names.push(n.name);
			parts.push('#' + n.name);
		} else if (n.type === 'TypeSelector' && typeof n.name === 'string') {
			tags.push(n.name.toLowerCase());
			parts.push(n.name.toLowerCase());
		}
	});
	return { names, tags, text: parts.join('') || '(selector)' };
}

function isCssPillRule(
	rule: Record<string, unknown>,
	classToTags: ReadonlyMap<string, ReadonlySet<string>>
): string | null {
	const block = rule.block as { children?: Array<Record<string, unknown>> } | undefined;
	if (!Array.isArray(block?.children)) return null;
	const decls = new Map<string, string>();
	for (const d of block.children) {
		if (d.type === 'Declaration' && typeof d.property === 'string' && typeof d.value === 'string') {
			decls.set(d.property.toLowerCase(), d.value.trim());
		}
	}
	const radius = decls.get('border-radius');
	if (!radius) return null;
	const px = parsePixelRadius(radius);
	if (px < 99) return null; // Only fully-rounded pill radii (e.g. 999px / 9999px / >=99px)

	const info = selectorInfo(rule);
	if (info.tags.some((t) => MEDIA_OR_INPUT_TAGS.has(t))) return null;
	if (info.names.some((n) => EXEMPT_SELECTOR_WORDS.test(n))) return null;
	if (decls.has('object-fit')) return null;
	const w = decls.get('width');
	const h = decls.get('height');
	if (w && h && w === h) return null; // Equal width/height circle (avatar/icon/dot), not a pill label

	// Check actual DOM tags in the template for any matched class: exempt if used on img/input/textarea/select.
	const matchedTags = new Set<string>(info.tags);
	for (const name of info.names) {
		for (const tag of classToTags.get(name) ?? []) matchedTags.add(tag);
	}
	if ([...matchedTags].some((t) => MEDIA_OR_INPUT_TAGS.has(t))) return null;
	const looksLikeLabel =
		[...matchedTags].some((t) => PILL_LABEL_TAGS.has(t)) ||
		decls.has('padding') ||
		decls.has('font-size') ||
		decls.has('white-space') ||
		/inline-flex|inline-block/i.test(decls.get('display') ?? '');
	if (!looksLikeLabel) return null;
	return info.text;
}

function collectDemandedBlocks(
	cardName: string,
	plan?: {
		bindings?: ReadonlyArray<{ component?: string; label?: string; prop?: string }>;
		components?: ReadonlyArray<string | { component?: string }>;
	}
): ChatSharedBlockName[] {
	const rule = CHAT_SHARED_CARD_RULES[cardName];
	if (!rule) return [];
	if (!plan) return [...rule.blocks];
	const mentioned = new Set<string>();
	for (const c of plan.components ?? []) {
		const compPath = typeof c === 'string' ? c : c?.component;
		if (compPath) mentioned.add(basename(compPath, '.svelte'));
	}
	for (const b of plan.bindings ?? []) {
		if (b.component) mentioned.add(basename(b.component, '.svelte'));
	}
	const demanded = rule.blocks.filter((block) => mentioned.has(block));
	// If plan explicitly names building blocks, enforce those demanded blocks; otherwise enforce ActionButton & StatusPill baseline.
	return demanded.length ? demanded : [];
}

function checkActionButtonAriaLabel(node: Record<string, unknown>, filePath: string, findings: string[]): void {
	if (node.name !== 'ActionButton') return;
	const attrs = (node.attributes as AST.Attribute[] | undefined) ?? [];
	const label = attrLiteral(node as unknown as AST.RegularElement, 'label').trim();
	if (!label || /\p{L}/u.test(label)) return;
	const ariaAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'ariaLabel');
	const hasDynamicAria = Boolean(ariaAttr && !Array.isArray(ariaAttr.value) && ariaAttr.value !== true);
	const ariaLit = attrLiteral(node as unknown as AST.RegularElement, 'ariaLabel').trim();
	if (!hasDynamicAria && !/\p{L}/u.test(ariaLit)) {
		findings.push(`${filePath} — Shared parts violation: <ActionButton label="${label}"> has no letters and requires a readable ariaLabel (e.g. ariaLabel="Close chat")`);
	}
}

/**
 * AST-only check enforcing shared building blocks on chat cards AND composite building blocks.
 * Only ActionButton (the button wrapper) is exempt from button checks and only StatusPill (the pill wrapper) is exempt from pill checks.
 */
export function checkChatSharedParts(
	filePath: string,
	source: string,
	plan?: {
		bindings?: ReadonlyArray<{ component?: string; kind?: string; prop?: string; label?: string }>;
		components?: ReadonlyArray<string | { component?: string }>;
	}
): ChatSharedPartsCheckResult {
	const componentName = basename(filePath, '.svelte');
	const isBlock = isChatSharedBuildingBlock(componentName);
	const blockDeps = isBlock ? CHAT_SHARED_BLOCK_DEPS[componentName] : undefined;
	const rule = CHAT_SHARED_CARD_RULES[componentName] ?? (blockDeps ? { mode: 'enforce' as const, blocks: blockDeps } : undefined);
	if (!rule) return { issues: [], warnings: [] };

	let doc: ReturnType<typeof parse>;
	try {
		doc = parse(source, { modern: true });
	} catch {
		return { issues: [], warnings: [] };
	}

	const findings: string[] = [];
	const usedComponents = new Set<string>();
	const classToTags = new Map<string, Set<string>>();
	const statusFieldProps = new Set(
		(plan?.bindings ?? [])
			.filter((b) => b.component === filePath && b.kind === 'field' && typeof b.prop === 'string' && STATUS_FIELD_RE.test(b.prop))
			.map((b) => b.prop!)
	);
	const allowButtons = componentName === 'ActionButton';
	const allowPills = componentName === 'StatusPill';

	walkAst(doc.fragment, (node) => {
		if (node.type === 'Component' && typeof node.name === 'string') {
			usedComponents.add(node.name);
			if (!allowButtons && FORBIDDEN_BUTTON_ATOMS.has(node.name)) {
				findings.push(`${filePath} — Shared parts violation: direct <${node.name}> is forbidden in ${componentName}; use <ActionButton>`);
			}
			checkActionButtonAriaLabel(node, filePath, findings);
			return;
		}
		if (node.type !== 'RegularElement') return;
		const el = node as unknown as AST.RegularElement;
		const tag = el.name.toLowerCase();
		for (const cls of attrLiteral(el, 'class').split(/\s+/).filter(Boolean)) {
			const set = classToTags.get(cls) ?? new Set<string>();
			set.add(tag);
			classToTags.set(cls, set);
		}
		if (!allowButtons) {
			if (tag === 'button') {
				findings.push(`${filePath} — Shared parts violation: raw <button> is forbidden in ${componentName}; use <ActionButton>`);
			} else if (tag === 'input' && RAW_INPUT_BUTTON_TYPES.has(attrLiteral(el, 'type').toLowerCase())) {
				findings.push(`${filePath} — Shared parts violation: raw <input type="${attrLiteral(el, 'type')}"> is forbidden in ${componentName}; use <ActionButton>`);
			} else if (attrLiteral(el, 'role').toLowerCase() === 'button') {
				findings.push(`${filePath} — Shared parts violation: role="button" on <${tag}> is forbidden in ${componentName}; use <ActionButton>`);
			}
		}
		if (!allowPills) {
			const df = attrLiteral(el, 'data-field');
			const cls = attrLiteral(el, 'class');
			const expectsStatusPill = rule.blocks.includes('StatusPill');
			if (expectsStatusPill && df && (STATUS_FIELD_RE.test(df) || statusFieldProps.has(df))) {
				findings.push(`${filePath} — Shared parts violation: status field "${df}" on <${tag}> must use <StatusPill> in ${componentName}`);
			} else if (/\b(?:sp-pill|status-pill|pill)\b/i.test(cls)) {
				findings.push(`${filePath} — Shared parts violation: custom pill element <${tag} class="${cls}"> is forbidden in ${componentName}; use <StatusPill>`);
			}
		}
	});

	if (!allowPills) {
		walkAst(doc.css, (node) => {
			if (node.type !== 'Rule') return;
			const pillSel = isCssPillRule(node, classToTags);
			if (pillSel) {
				findings.push(`${filePath} — Shared parts violation: custom pill style "${pillSel}" in ${componentName}; use <StatusPill>`);
			}
		});
	}

	const requiredBlocks = isBlock ? [...(blockDeps ?? [])] : collectDemandedBlocks(componentName, plan);
	for (const block of requiredBlocks) {
		if (!usedComponents.has(block)) {
			findings.push(`${filePath} — Shared parts violation: ${componentName} does not use required building block <${block}>`);
		}
	}

	const unique = [...new Set(findings)];
	return rule.mode === 'report-only' ? { issues: [], warnings: unique } : { issues: unique, warnings: [] };
}

const FIXED_AGENT_NAME_RE = /\bchief\s+of\s+staff\b/i;
const FIXED_AGENT_PROP_RE = /^chiefOfStaff/i;
const FIXED_AGENT_ID_ATTRS = new Set(['id', 'agentid', 'data-agent', 'data-agent-id', 'data-item-id', 'itemid']);

/**
 * AST-only check for dock, AgentChat, and MessageCard: fixed agent names/ids ("Chief of Staff",
 * "cos", `chiefOfStaff*` props/identifiers) are a hard finding in component code.
 * Sample data and the single config value `DEFAULT_CHAT_AGENT_NAME` in chatSharedPartsConfig are exempt.
 */
export function checkNoFixedAgentInChat(filePath: string, source: string): string[] {
	const componentName = basename(filePath, '.svelte');
	if (!isGenericChatComponent(componentName)) return [];
	let doc: ReturnType<typeof parse>;
	try {
		doc = parse(source, { modern: true });
	} catch {
		return [];
	}
	const findings: string[] = [];
	walkAst(doc.instance, (node) => {
		if (node.type === 'Identifier' && typeof node.name === 'string' && FIXED_AGENT_PROP_RE.test(node.name)) {
			findings.push(`${filePath} — Fixed agent prop/identifier "${node.name}" is forbidden in ${componentName}; pass agent data generically`);
		} else if (node.type === 'Literal' && typeof node.value === 'string') {
			if (FIXED_AGENT_NAME_RE.test(node.value)) {
				findings.push(`${filePath} — Fixed agent name "${node.value.slice(0, 40)}" is forbidden in ${componentName}; read agent.name or DEFAULT_CHAT_AGENT_NAME`);
			} else if (node.value.trim().toLowerCase() === 'cos') {
				findings.push(`${filePath} — Fixed agent id "cos" is forbidden in ${componentName}; pass agent.id from data`);
			}
		} else if (node.type === 'TemplateElement') {
			const val = (node.value as { cooked?: string; raw?: string } | undefined)?.cooked ?? '';
			if (FIXED_AGENT_NAME_RE.test(val)) {
				findings.push(`${filePath} — Fixed agent name in template literal is forbidden in ${componentName}`);
			}
		}
	});
	walkAst(doc.fragment, (node) => {
		if (node.type === 'Text' && typeof node.data === 'string' && FIXED_AGENT_NAME_RE.test(node.data)) {
			findings.push(`${filePath} — Fixed agent name "${node.data.trim().slice(0, 40)}" in template is forbidden in ${componentName}; render {agent.name}`);
		} else if (node.type === 'Attribute' && typeof node.name === 'string') {
			if (FIXED_AGENT_PROP_RE.test(node.name)) {
				findings.push(`${filePath} — Fixed agent attribute/prop "${node.name}" is forbidden in ${componentName}`);
			}
			const attrVal = Array.isArray(node.value)
				? node.value
						.filter((v: Record<string, unknown>) => v?.type === 'Text' && typeof v.data === 'string')
						.map((v: Record<string, unknown>) => String(v.data))
						.join('')
				: '';
			if (FIXED_AGENT_NAME_RE.test(attrVal)) {
				findings.push(`${filePath} — Fixed agent name in ${node.name}="${attrVal.slice(0, 40)}" is forbidden in ${componentName}`);
			} else if (FIXED_AGENT_ID_ATTRS.has(node.name.toLowerCase()) && attrVal.trim().toLowerCase() === 'cos') {
				findings.push(`${filePath} — Fixed agent id "cos" in ${node.name}="cos" is forbidden in ${componentName}`);
			}
		}
	});
	return [...new Set(findings)];
}
