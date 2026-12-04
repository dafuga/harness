import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
	generateModel,
	generatePiece,
	type PieceKind
} from '../src/workflows/projects-sessions/generate-code/generateCode';
import { runHarness } from './support/cli';
import { withTempDir } from './support/temporary';

const pieces = (
	'controller service decorator component test feature migration view layout api store hook ' +
	'e2e adapter repository validator serializer policy job notification seeder command util ' +
	'mailer helper concern channel resource form partial initializer config middleware'
).split(' ') as PieceKind[];

/** The same check a new project's own `bun run check` starts with. */
function unformatted(root: string): string {
	const prettier = resolve('node_modules/prettier/bin/prettier.cjs');
	try {
		execFileSync('node', [prettier, '--check', '.'], { cwd: root, stdio: 'pipe' });
		return '';
	} catch (error) {
		return String((error as { stderr: Buffer }).stderr);
	}
}

test(
	'a fresh app stays formatted after every generator and a new loop',
	() =>
		withTempDir('harness-format-', async (parent) => {
			await runHarness(['new', 'app', 'demo'], parent);
			const root = join(parent, 'demo');
			for (const kind of pieces)
				await generatePiece({ kind, name: `CustomerSubscription-${kind}`, root });
			await generatePiece({ kind: 'initializer', name: 'DatabaseConnection', root });
			for (const adapter of ['d1', 'postgres', 'sqlite'])
				await generateModel({
					name: `InvoiceCustomerSubscription-${adapter}`,
					rawFields: ['title:string', 'body:text'],
					adapter,
					root
				});
			await runHarness(
				[
					'loop',
					'create',
					'checkout-flow',
					'--from',
					'feature',
					'--goal',
					'Customers can check out'
				],
				root
			);
			expect(unformatted(root)).toBe('');
		}),
	180_000
);

test(
	'generating the same long name again skips the files instead of refusing',
	() =>
		withTempDir('harness-format-again-', async (parent) => {
			await runHarness(['new', 'app', 'demo'], parent);
			const input = { kind: 'initializer' as const, name: 'DatabaseConnection' };
			const root = join(parent, 'demo');
			await generatePiece({ ...input, root });
			const again = await generatePiece({ ...input, root });
			expect(again.writes.map((write) => write.status)).toEqual(again.writes.map(() => 'skipped'));
		}),
	60_000
);
