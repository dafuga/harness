import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withTempDir } from './support/temporary';
import { expect, test } from 'vitest';
import { auditPath } from '../src/audit/development-tooling/audit';

test('every SvelteKit route segment form is a valid folder name, and nothing else in brackets is', () =>
	withTempDir('harness-audit-', async (root) => {
		const valid = ['[id]', '[...path]', '[[lang]]', '[id=integer]', '[...rest=slug]', '(group)'];
		const invalid = ['[..path]', '[Bad Name]', '[[lang]', '[id=]', '[...]', 'InboxFactory'];
		for (const area of [
			'designs/factories',
			'output/designs/factories',
			'output/build-plans/factories',
			'output/built-factories'
		]) {
			const dir = join(root, area, 'InboxFactory');
			await mkdir(dir, { recursive: true });
			await writeFile(join(dir, 'factory.json'), '{}');
		}
		for (const segment of [...valid, ...invalid]) {
			await mkdir(join(root, 'src/routes/pages', segment), { recursive: true });
			await writeFile(
				join(root, 'src/routes/pages', segment, '+server.ts'),
				'export const GET = () => new Response();\n'
			);
		}
		const findings = await auditPath(root);
		const flagged = findings
			.filter((finding) => finding.rule === 'folder-name-pattern')
			.map((finding) => finding.path.replace(/\/$/, '').split('/').pop());
		expect(flagged.sort()).toEqual([...invalid].sort());
	}));
