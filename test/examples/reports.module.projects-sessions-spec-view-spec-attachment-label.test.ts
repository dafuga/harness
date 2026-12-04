import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	specAttachmentAction,
	specAttachmentDetail,
	specAttachmentSource
} from '../../packages/reports/src/lib/projects-sessions/spec-view/specAttachmentLabel';
import type { TrackerAttachment } from '../../src/utils/projects-sessions/trackerAttachment.types';

const attachment = (fields: Partial<TrackerAttachment>): TrackerAttachment => ({
	id: 'attachment-1',
	kind: 'doc',
	title: 'Plan.md',
	bytes: 128,
	...fields
});

test('Labels an attachment with its pull request', () => {
	const withPr = attachment({ pr: 42 });
	const withoutPr = attachment({});
	const output = [specAttachmentDetail(withPr), specAttachmentDetail(withoutPr)];
	expect(output).toEqual(['Plan.md · PR 42', 'Plan.md']);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentDetail',
			state: 'labels-an-attachment-with-its-pull-request',
			evidence: 'examples-cases',
			file: 'labels-an-attachment-with-its-pull-request.json'
		},
		[
			{ name: 'attachment with pull request', input: withPr, output: output[0] },
			{ name: 'attachment without pull request', input: withoutPr, output: output[1] }
		]
	);
});

test('Labels each attachment kind', () => {
	const fixtures = (['design', 'spec', 'doc'] as const).map((kind) => attachment({ kind }));
	const output = fixtures.map(specAttachmentAction);
	const detail = fixtures.map(specAttachmentDetail);
	expect(output).toEqual(['View design', 'View spec', 'View document']);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentDetail',
			state: 'labels-each-attachment-kind',
			evidence: 'examples-cases',
			file: 'labels-each-attachment-kind.json'
		},
		fixtures.map((input, index) => ({
			name: `${input.kind} attachment detail`,
			input,
			output: detail[index]
		}))
	);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentAction',
			state: 'labels-each-attachment-kind',
			evidence: 'examples-cases',
			file: 'labels-each-attachment-kind.json'
		},
		fixtures.map((input, index) => ({
			name: `${input.kind} attachment`,
			input,
			output: output[index]
		}))
	);
});

test('Uses the explicit source URL first', () => {
	const input = attachment({
		url: 'https://example.invalid/design',
		repo: 'example/demo',
		path: 'notes/Plan One.md',
		ref: 'commit123'
	});
	const output = specAttachmentSource(input);
	const detail = specAttachmentDetail(input);
	expect(output).toBe('https://example.invalid/design');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentDetail',
			state: 'uses-the-explicit-source-url-first',
			evidence: 'examples-cases',
			file: 'uses-the-explicit-source-url-first.json'
		},
		[{ name: 'attachment detail', input, output: detail }]
	);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentSource',
			state: 'uses-the-explicit-source-url-first',
			evidence: 'examples-cases',
			file: 'uses-the-explicit-source-url-first.json'
		},
		[{ name: 'explicit URL takes precedence over pinned repository fields', input, output }]
	);
});

test('Builds the pinned source link or returns null', () => {
	const pinned = attachment({ repo: 'example/demo', ref: 'commit123', path: 'notes/Plan One.md' });
	const unpinned = attachment({ repo: 'example/demo', path: 'notes/Plan One.md' });
	const pinnedOutput = specAttachmentSource(pinned);
	const unpinnedOutput = specAttachmentSource(unpinned);
	const pinnedDetail = specAttachmentDetail(pinned);
	const unpinnedDetail = specAttachmentDetail(unpinned);
	expect(pinnedOutput).toBe('https://github.com/example/demo/blob/commit123/notes/Plan%20One.md');
	expect(unpinnedOutput).toBeNull();
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentDetail',
			state: 'builds-the-pinned-source-link-or-returns-null',
			evidence: 'examples-cases',
			file: 'builds-the-pinned-source-link-or-returns-null.json'
		},
		[
			{ name: 'pinned attachment detail', input: pinned, output: pinnedDetail },
			{ name: 'unpinned attachment detail', input: unpinned, output: unpinnedDetail }
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-spec-view-spec-attachment-label',
			symbol: 'specAttachmentSource',
			state: 'builds-the-pinned-source-link-or-returns-null',
			evidence: 'examples-cases',
			file: 'builds-the-pinned-source-link-or-returns-null.json'
		},
		[
			{ name: 'complete pinned source fields', input: pinned, output: pinnedOutput },
			{ name: 'missing ref returns null', input: unpinned, output: unpinnedOutput }
		]
	);
});
