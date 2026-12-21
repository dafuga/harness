import { PrototypesFactory } from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';
import { render } from 'svelte/server';
import PrototypeCanvas from '../../src/components/projects-sessions/hub-home/PrototypeCanvas.svelte';
import { test, expect, vi } from 'vitest';
import {
	mergeProjects,
	importSelection
} from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import { initialProjectPlans } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
test('private imports retain one plan per project when the prototype is replaced', () => {
	const entry = { project: 'elan', name: 'Élan', revision: 'a'.repeat(64) };
	const other = { ...entry, project: 'fluora', name: 'Fluora' };
	const next = { ...entry, revision: 'b'.repeat(64) };
	const before = initialProjectPlans([entry]);
	const after = initialProjectPlans([entry, other, next]);
	expect(after).toHaveLength(2);
	expect(after[0].id).toBe(before[0].id);
	expect(after[0].prototype).toEqual(next);
	expect(after[0].sections).toEqual(['Prototype', 'Pages', 'Components', 'Factories']);
	expect(initialProjectPlans([])).toEqual([]);
});
test('mergeProjects deduplicates accented and plain names without dropping imported prototypes', () => {
	const revA = 'a'.repeat(64);
	const revB = 'b'.repeat(64);
	const revC = 'c'.repeat(64);
	const merged = mergeProjects(
		[
			{ id: 'base-nudge', name: 'Nudge' },
			{ id: 'base-elan', name: 'Élan' }
		],
		[
			{ project: 'nudge', name: 'nudge', revision: revA },
			{ project: 'elan', name: 'E\u0301lan', revision: revB },
			{ project: 'fluora', name: 'Fluora', revision: revC }
		]
	);
	expect(merged.map((p) => [p.id, p.name, p.isBase, p.imported?.project])).toEqual([
		['base-nudge', 'Nudge', true, 'nudge'],
		['base-elan', 'Élan', true, 'elan'],
		['import:fluora', 'Fluora', false, 'fluora']
	]);
	expect(importSelection('import:fluora', merged[2].imported!)).toEqual({
		projectId: 'import:fluora',
		branch: '',
		commit: revC,
		version: revC.slice(0, 8),
		part: 'Fluora'
	});
});

async function sha256Hex(text: string): Promise<string> {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

test('PrototypesFactory lists, reads, verifies integrity, and comments over web', async () => {
	const html = '<!DOCTYPE html><html><head><title>Élan</title></head><body>Hi</body></html>';
	const revision = await sha256Hex(html);
	const requestId = crypto.randomUUID();
	const msg = { id: 'm1', threadId: 't1', revision, text: 'Spacing', at: '2026-12-20T10:00:00Z' };
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		if (init?.method === 'POST') return Response.json({ ok: true });
		if (String(input).includes('?project=elan'))
			return Response.json({ project: 'elan', name: 'Élan', revision, html, messages: [msg] });
		return Response.json({ projects: [{ project: 'elan', name: 'Élan', revision }] });
	});
	const factory = new PrototypesFactory(fetchMock as unknown as typeof fetch);
	expect(await factory.listImports()).toEqual([{ project: 'elan', name: 'Élan', revision }]);
	const review = await factory.readImport('elan');
	expect(review.html).toBe(html);
	expect(review.images).toEqual([]);
	expect(review.messages[0]).toMatchObject({
		id: 'm1',
		threadId: 't1',
		text: 'Spacing',
		at: msg.at
	});
	expect(await review.comment?.(' Tighten header ', requestId, 't1')).toBe('shared');
	expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/prototypes/imports', {
		cache: 'no-store',
		redirect: 'error',
		credentials: 'same-origin'
	});
	const body = JSON.stringify({
		action: 'comment',
		project: 'elan',
		revision,
		text: 'Tighten header',
		requestId,
		threadId: 't1'
	});
	expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/prototypes/imports', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		credentials: 'same-origin',
		redirect: 'error'
	});
});

test('PrototypesFactory rejects tampered HTML, wrong project, oversized HTML, and bad slugs', async () => {
	const html = '<!doctype html><html><body>ok</body></html>';
	const revision = await sha256Hex(html);
	const factory = new PrototypesFactory();
	const detail = (patch: Record<string, unknown>) => async () => ({
		project: 'elan',
		name: 'Élan',
		revision,
		html,
		messages: [],
		...patch
	});
	await expect(factory.listImports(async () => ({ projects: [] }))).resolves.toEqual([]);
	await expect(factory.readImport('Bad Slug', detail({}))).rejects.toThrow();
	await expect(factory.readImport('elan', detail({ project: 'other' }))).rejects.toThrow(
		'project mismatch'
	);
	await expect(factory.readImport('elan', detail({ revision: '0'.repeat(64) }))).rejects.toThrow(
		'revision mismatch'
	);
	const bundle = 'a'.repeat(4_700_000);
	await expect(
		factory.readImport('elan', detail({ html: bundle, revision: await sha256Hex(bundle) }))
	).resolves.toHaveProperty('html');
	const big = 'a'.repeat(5_242_881);
	const bigPatch = { html: big, revision: await sha256Hex(big) };
	await expect(factory.readImport('elan', detail(bigPatch))).rejects.toThrow('size limit');
	const note = { project: 'elan', revision, text: 'note', requestId: crypto.randomUUID() };
	await expect(factory.commentImport(note, async () => ({ ok: false }))).rejects.toThrow();
});

test('PrototypeCanvas sandboxes interactive HTML with allow-scripts, no-referrer, and strict CSP after doctype', () => {
	const review = { images: [], messages: [], consumers: [], image: async () => '' };
	for (const html of [
		'<!DOCTYPE html><html><head></head><body><script>1</script></body></html>',
		'\uFEFF<!doctype html><html><body>hi</body></html>',
		'<html><body>no doctype</body></html>'
	]) {
		const rendered = render(PrototypeCanvas, {
			props: { title: 'Élan', review: { ...review, html } }
		}).body;
		expect(rendered).toContain('sandbox="allow-scripts"');
		expect(rendered).not.toContain('allow-same-origin');
		expect(rendered).not.toContain('allow-forms');
		expect(rendered).toContain('referrerpolicy="no-referrer"');
		expect(rendered).toMatch(
			/srcdoc="&lt;!doctype html>&lt;meta http-equiv=&quot;Content-Security-Policy&quot;/i
		);
		for (const directive of [
			"default-src 'none'",
			"script-src 'unsafe-inline'",
			"style-src 'unsafe-inline'",
			'img-src data: blob:',
			'font-src data: blob:',
			'media-src data: blob:',
			"connect-src 'none'"
		])
			expect(rendered).toContain(directive);
	}
	const imageOnly = render(PrototypeCanvas, { props: { title: 'Image', review } }).body;
	expect(imageOnly).not.toContain('<iframe');
	expect(imageOnly).toContain('No design images published.');
});

import { projectChoices } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import { observeProjectRead } from '../../src/lib/projects-sessions/hub-home/prototypeReview';
import { view } from './hub-personal-workspace.fixture';

test('owner imports join existing projects, with one initial plan and no second Élan', () => {
	const imports = ['elan', 'nudge', 'fluora'].map((project, i) => ({
		project,
		name: ['Élan', 'Nudge', 'Fluora'][i],
		revision: 'a'.repeat(64)
	}));
	const data = {
		...view,
		native: undefined,
		projects: [],
		projectDirectory: [{ name: 'Elan', state: 'quiet' as const, needsYou: 0 }]
	};
	const rows = projectChoices(data, true, initialProjectPlans(imports));
	expect(rows.map((row) => row.label)).toEqual(['Harness', 'Élan', 'Nudge', 'Fluora']);
	expect(rows.map((row) => row.initial?.id)).toEqual([
		undefined,
		'initial:elan',
		'initial:nudge',
		'initial:fluora'
	]);
	expect(projectChoices(data, true).every((row) => !row.initial)).toBe(true);
});

test('a replaced owner request cannot publish old imports after disposal', async () => {
	const apply = vi.fn(),
		fail = vi.fn();
	const dispose = observeProjectRead(Promise.resolve(['old']), apply, fail);
	dispose();
	await Promise.resolve();
	expect(apply).not.toHaveBeenCalled();
	expect(fail).not.toHaveBeenCalled();
});
test('Projects shows one Harness and uses the imported display name on the tracker chip', () => {
	const projectDirectory = ['harness', 'Harness', 'elan', 'Elan'].map((name) => ({
		name,
		state: 'quiet' as const,
		needsYou: 0
	}));
	const entry = { project: 'elan', name: 'Élan', revision: 'a'.repeat(64) };
	const rows = projectChoices(
		{ ...view, native: undefined, projects: [], projectDirectory },
		true,
		initialProjectPlans([entry])
	);
	expect(rows.map((row) => row.label)).toEqual(['Harness', 'Élan']);
	expect(rows[1].tracker?.name).toBe('elan');
	expect(rows[1].initial?.prototype).toBe(entry);
});
