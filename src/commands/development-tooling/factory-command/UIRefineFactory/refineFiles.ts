import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import postcss from 'postcss';
import { z } from 'zod';
import { checkGit } from '../../../../../scripts/shared-checks/checkGit';
import { hubUnits } from '../../../../../scripts/shared-checks/checkHubUnits';
import { appStyleTokensConfig } from '../../../../../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';
import { editableSelectors, editableStyles } from './existingUiStyles';
import { imports, pinned } from '../../build-command/UIBuildFactory/existingUiFiles';
import { applyUsableStyles } from './existingUiUsableStyles';
import type { FactoryJsonRecord } from '../factoryBuild.types';

const exec = promisify(execFile);
const editable = /^packages\/(?:hub|reports)\/src\/[\w./-]+\.(?:css|svelte)$/;
const commit = z.string().regex(/^[a-f0-9]{40}$/);
const markup = z.strictObject({ file: z.string(), before: z.string().min(1), after: z.string() });

async function git(root: string, args: string[]) {
	const { stdout } = await exec('git', args, { cwd: root, maxBuffer: 16 * 1024 * 1024 });
	return stdout.trim();
}

function componentFiles(root: string, parts: readonly string[], tracked: string[]) {
	const wanted = new Set(parts);
	const units = hubUnits(root, tracked).filter((unit) => wanted.has(unit.name));
	return new Map(
		parts.map((part) => [
			part,
			[
				...new Set(
					units
						.filter((unit) => unit.name === part)
						.flatMap((unit) => unit.paths)
						.filter((path) => path.endsWith('.svelte'))
				)
			]
		])
	);
}

/** Everything outside the script blocks, so an edit can never reach code. */
function outsideScripts(source: string) {
	return source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (code) => ' '.repeat(code.length));
}

/** The named design values an edit may use, without the aliases kept for old code. */
function designTokens(root: string) {
	const { tokenFile, legacyAliases } = appStyleTokensConfig;
	const tokens = new Map<string, string>();
	postcss.parse(pinned(root, tokenFile)).walkRules(':root', (rule) => {
		if (rule.parent?.type === 'root')
			rule.walkDecls(/^--/, (token) => {
				if (!legacyAliases.test(token.prop)) tokens.set(token.prop, token.value);
			});
	});
	return [...tokens].map(([name, value]) => ({ name, value }));
}

/** `style-files:read`: the rules and markup that may change for the given parts. */
export async function refineReadStyles(_root: string, request: FactoryJsonRecord) {
	const root = z.string().min(1).parse(request.worktree);
	const parts = z.array(z.string()).min(1).parse(request.parts);
	const tracked = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const own = componentFiles(root, parts, tracked);
	const paths = new Set(tracked);
	return {
		tokens: designTokens(root),
		parts: parts.map((part) => {
			const targets = own.get(part)!;
			const files = [...imports(root, targets)].filter((file) => {
				// A .svelte import can resolve to a TypeScript rune module, which has no styles.
				if (file.endsWith('.svelte') && !paths.has(file) && paths.has(file + '.ts')) return false;
				return editable.test(file);
			});
			const sources = files.map((file) => [file, pinned(root, file)] as const);
			const styled = sources.filter(
				([file, text]) => file.endsWith('.css') || (targets.includes(file) && /<style\b/.test(text))
			);
			return {
				part,
				files: targets,
				selectors: styled.flatMap(([file, text]) => editableSelectors(file, text)),
				declarations: styled.flatMap(([file, text]) => editableStyles(file, text)),
				markup: targets.map((file) => ({ file, text: outsideScripts(pinned(root, file)).trim() }))
			};
		})
	};
}

function applyMarkup(files: Map<string, string>, edits: readonly unknown[]) {
	const skipped: string[] = [];
	const current = new Map(files);
	for (const value of edits) {
		const edit = markup.safeParse(value);
		const source = edit.success ? current.get(edit.data.file) : undefined;
		if (!edit.success || source === undefined) {
			skipped.push('Markup edit names a file outside the chosen parts');
			continue;
		}
		const { file, before, after } = edit.data;
		const at = outsideScripts(source).indexOf(before);
		if (at < 0 || outsideScripts(source).indexOf(before, at + 1) >= 0)
			skipped.push('Unknown or repeated markup: ' + before.slice(0, 80));
		else if (/<script\b|\bon[a-z]+\s*=|javascript:|\{@html/i.test(after))
			skipped.push('Markup edit touches code: ' + after.slice(0, 80));
		else current.set(file, source.slice(0, at) + after + source.slice(at + before.length));
	}
	return { files: current, skipped };
}

/** `style-files:commit`: write the usable edits of one round as one local commit. */
export async function refineCommitStyles(_root: string, request: FactoryJsonRecord) {
	const root = z.string().min(1).parse(request.worktree);
	const allowed = z.array(z.string().regex(editable)).min(1).parse(request.files);
	const before = new Map(allowed.map((file) => [file, pinned(root, file)]));
	const marked = applyMarkup(before, z.array(z.unknown()).parse(request.markup ?? []));
	const styled = applyUsableStyles(marked.files, z.array(z.unknown()).parse(request.styles ?? []));
	const after = new Map([...marked.files, ...styled.changes]);
	const changed = allowed.filter((file) => after.get(file) !== before.get(file));
	const skipped = [...marked.skipped, ...styled.skipped];
	if (!changed.length) return { commit: null, files: [], skipped };
	for (const file of changed) writeFileSync(resolve(root, file), after.get(file)!);
	try {
		await git(root, ['add', '--', ...changed]);
		await git(root, ['commit', '-q', '-m', z.string().min(1).max(72).parse(request.message)]);
	} catch (error) {
		await git(root, ['reset', '-q', '--', ...changed]);
		for (const file of changed) writeFileSync(resolve(root, file), before.get(file)!);
		throw error;
	}
	return { commit: await git(root, ['rev-parse', 'HEAD']), files: changed, skipped };
}

/** `style-files:restore`: drop one refine commit. Anything else in the checkout stops it. */
export async function refineRestoreStyles(_root: string, request: FactoryJsonRecord) {
	const root = z.string().min(1).parse(request.worktree);
	const best = commit.parse(request.commit);
	const head = await git(root, ['rev-parse', 'HEAD']);
	if (head === best) return { commit: head };
	if (await git(root, ['status', '--porcelain'])) throw Error('The checkout has other changes');
	if ((await git(root, ['rev-parse', 'HEAD^'])) !== best)
		throw Error('Only the last refine commit can be undone');
	await git(root, ['reset', '-q', '--keep', best]);
	return { commit: readHead(root) };
}

const readHead = (root: string) => checkGit(root, ['rev-parse', 'HEAD']);
