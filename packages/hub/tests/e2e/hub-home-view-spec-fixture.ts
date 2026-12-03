import { readFile } from 'node:fs/promises';
import type { Page } from '../../../../test/support/browserTest';
import { talk } from './hub-home-click-through';
import { design } from './hub-home-ask-design';
import { hubHomeFixture } from './hub-home-fixture';

const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 820, height: 1180 },
	phone: { width: 390, height: 844 }
};
const sample = [
	'# Notes service',
	'## Parts',
	'| Part | What it does | Owner | Notes |',
	'| --- | --- | --- | --- |',
	'| API | Stores notes | Service | REST over HTTPS |',
	'## Flow',
	'```mermaid',
	'flowchart LR',
	'  App --> API --> Store',
	'```',
	'![sketch](sketch.png) ![remote](https://tracking.example/pixel.png)',
	'<script>window.specRan = true</script><img src="x" onerror="window.specRan = true">',
	'[bad](javascript:window.specRan=true) [good](https://example.com/)',
	'<form action="https://tracking.example"><input name="a"></form>'
].join('\n');
export const pixel =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==';
export const attachment = {
	id: 'a'.repeat(64),
	kind: 'spec' as const,
	title: process.env.SPEC_PROOF_TITLE ?? 'notes-service.md',
	repo: 'acme/notes',
	pr: Number(process.env.SPEC_PROOF_PR ?? 12),
	path: 'specifications/notes-service.md',
	ref: process.env.SPEC_PROOF_REF ?? 'abcdef123456',
	bytes: 1
};

export async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/view-spec';
	await page.screenshot({ path: `${directory}/${name}.png`, animations: 'disabled' });
}

function reviewAsk(review?: 'design' | 'plan') {
	return {
		question: review
			? `Review the ${review} (abcdef123456)?`
			: 'Approve the service spec and start the build?',
		options: review
			? [
					{ label: 'Approve', effect: 'Records approval.', recommended: true as const },
					{ label: 'Request changes', effect: 'Returns feedback.' }
				]
			: [
					{
						label: 'Approve and start the build',
						effect: 'Merges the spec.',
						recommended: true as const
					},
					{ label: 'Approve a smaller first part', effect: 'The rest becomes later tasks.' },
					{ label: 'Ask for changes', effect: 'The session revises it and asks again.' }
				]
	};
}

export async function chatWithSpec(
	page: Page,
	size: keyof typeof sizes,
	review?: 'design' | 'plan',
	freezeTime = true,
	attachedDesign = design
) {
	await page.setViewportSize(sizes[size]);
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, 'default', { freezeTime });
	const [chief] = fixture.snapshot.agents;
	const ask = reviewAsk(review);
	const notes = {
		...chief,
		...ask,
		id: 'notes',
		name: 'notes',
		itemId: 'item-notes',
		confirm: undefined,
		messages: []
	};
	fixture.snapshot.agents.push(notes);
	fixture.snapshot.openAsks = [
		{
			...ask,
			itemId: 'item-notes',
			agentId: 'notes',
			agentName: 'notes',
			title: 'Notes service spec',
			attachments:
				review === 'design'
					? [attachedDesign]
					: review === 'plan'
						? [{ id: attachment.id, bytes: attachment.bytes, kind: 'doc', title: 'Plan' }]
						: [attachment, design],
			since: notes.since
		}
	];
	const proof = process.env.SPEC_PROOF_FILE;
	const markdown = proof ? await readFile(proof, 'utf8') : sample;
	const outside: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('tracking.example')) outside.push(request.url());
	});
	await page.route('**/api/hub-home/doc?**', (route) =>
		route.fulfill({ json: { markdown, images: { 'sketch.png': pixel } } })
	);
	await page.goto('/?page=tasks');
	if (!review) await talk(page, 'notes');
	return { fixture, outside, proof };
}
