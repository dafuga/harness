// @harness-uid u_mnlvukvqc6
import { auditBlocks } from '../blockRules';
import { auditTypePlacement } from '../architectureRules';
import { auditFileLength } from '../commonRules';
import { auditAtomicComposition } from '../atomicComposition';
import { auditOverviewLayout } from '../overviewLayout';
import { auditListBox } from '../listBox';
import type { AuditAdapter, AuditFile } from './types';

const routeFiles = new Set(['+page', '+layout', '+error']);

export const svelteAdapter: AuditAdapter = {
	id: 'svelte',
	label: 'Svelte',
	profiles: ['app', 'dapp'],
	extensions: ['.svelte'],
	optionalTools: ['svelte-check', 'eslint'],
	audit(file) {
		const script = scriptContents(file.contents);
		return [
			...auditFileLength(file.relativePath, file.lines, file.limits),
			...auditScriptLanguage(file),
			...auditSveltePath(file),
			...auditTypePlacement(file),
			...auditAtomicComposition(file),
			...auditOverviewLayout(file),
			...auditListBox(file),
			...(script ? auditBlocks(file.relativePath, script.split('\n'), file.limits) : [])
		];
	}
};

function auditScriptLanguage(file: AuditFile) {
	if (!/<script\b/.test(file.contents) || /<script\s+lang="ts"/.test(file.contents)) return [];

	return [
		{
			path: file.relativePath,
			rule: 'svelte-script-lang',
			message: 'Svelte script blocks should use lang="ts".'
		}
	];
}

function auditSveltePath(file: AuditFile) {
	const name = file.relativePath.split('/').at(-1)?.replace('.svelte', '') ?? '';
	if (file.relativePath.startsWith('src/routes/') && !routeFiles.has(name)) {
		return [
			{
				path: file.relativePath,
				rule: 'svelte-route-file',
				message: 'Route Svelte files should use +page, +layout, or +error.'
			}
		];
	}

	// `<Part>.<Name>.svelte` is a split component's companion file.
	const pascalName = /^[A-Z][A-Za-z0-9]*(?:\.[A-Z][A-Za-z0-9]*)?$/;
	if (file.relativePath.startsWith('src/components/') && !pascalName.test(name)) {
		return [
			{
				path: file.relativePath,
				rule: 'svelte-component-name',
				message: 'Component files should use PascalCase names.'
			}
		];
	}

	return [];
}

function scriptContents(contents: string): string | undefined {
	return contents.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1];
}
