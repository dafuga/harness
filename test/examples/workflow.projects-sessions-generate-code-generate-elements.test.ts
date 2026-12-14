import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { generateElements } from '../../src/workflows/projects-sessions/generate-code/generateElements';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { expect } from '../verificationExpect';

const unitId = 'workflow.projects-sessions-generate-code-generate-elements';

async function assertAtomRegeneration(root: string) {
	const button = 'src/components/atoms/HtmlButton.svelte';
	const svg = 'src/components/atoms/SvgCircle.svelte';
	const missing = 'src/components/atoms/HtmlInputCheckbox.svelte';
	const buttonSource = readFileSync(join(root, button), 'utf8');
	const svgSource = readFileSync(join(root, svg), 'utf8');
	const missingSource = readFileSync(join(root, missing), 'utf8');
	const buttonUid = '<!-- @harness-uid u_abcdefghij -->';
	const svgUid = '<!-- @harness-uid u_klmnopqrst -->';
	const registeredSvg = svgSource.replace('<svelte:options', `${svgUid}\n<svelte:options`);
	writeFileSync(join(root, svg), registeredSvg);
	writeFileSync(join(root, button), `${buttonUid}\n${buttonSource.replace("'button'", "'div'")}`);
	await expect(generateElements({ root })).rejects.toThrow(`Refusing to overwrite ${button}`);

	const forced = await generateElements({ root, force: true });
	expect(readFileSync(join(root, button), 'utf8')).toBe(`${buttonUid}\n${buttonSource}`);
	expect(forced.writes.find(({ path }) => path === button)?.status).toBe('overwritten');
	expect(readFileSync(join(root, svg), 'utf8')).toBe(registeredSvg);
	expect(forced.writes.find(({ path }) => path === svg)?.status).toBe('skipped');

	rmSync(join(root, missing));
	const rerun = await generateElements({ root });
	expect(rerun.writes.filter(({ status }) => status !== 'skipped')).toEqual([
		{ path: missing, contents: missingSource, status: 'created' }
	]);
	expect(readFileSync(join(root, missing), 'utf8')).toBe(missingSource);
}

function record(state: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId,
			symbol: 'generateElements',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: state, input, output }]
	);
}

test('Installs canonical atoms in an app project', async () => {
	await withTempDir('generate-elements-app-', async (root) => {
		writeFileSync(join(root, 'package.json'), JSON.stringify({ harness: { kind: 'app' } }));
		const result = await generateElements({ root });
		expect(result.kind).toBe('elements');
		expect(result.name).toBe('HTML and SVG atoms');
		expect(result.exportsUpdated).toBe(false);
		await assertAtomRegeneration(root);
		record(
			'installs-canonical-atoms-in-an-app-project',
			{ root },
			{
				kind: result.kind,
				name: result.name,
				writes: result.writes.map(({ path }) => path),
				exportsUpdated: result.exportsUpdated
			}
		);
	});
});

test('Retains an existing shared native atom library', async () => {
	await withTempDir('generate-elements-shared-', async (root) => {
		writeFileSync(join(root, 'package.json'), JSON.stringify({ harness: { kind: 'game' } }));
		mkdirSync(join(root, 'src/components'), { recursive: true });
		mkdirSync(join(root, 'src/shared/atoms'), { recursive: true });
		writeFileSync(
			join(root, 'src/components/Feature.svelte'),
			'<!-- @harness-atoms ../shared/atoms -->'
		);
		writeFileSync(join(root, 'src/shared/atoms/HtmlButton.svelte'), '<button></button>');
		const result = await generateElements({ root, force: true });
		expect(result.name).toBe('existing shared native atom library');
		expect(result.writes).toEqual([]);
		record(
			'retains-an-existing-shared-native-atom-library',
			{ root, force: true },
			{
				kind: result.kind,
				name: result.name,
				writes: result.writes,
				exportsUpdated: result.exportsUpdated
			}
		);
	});
});

test('Rejects a non-app project', async () => {
	await withTempDir('generate-elements-library-', async (root) => {
		writeFileSync(join(root, 'package.json'), JSON.stringify({ harness: { kind: 'lib' } }));
		let error: unknown;
		try {
			await generateElements({ root });
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toContain('Elements require a Harness app project.');
		record(
			'rejects-a-non-app-project',
			{ root },
			{
				name: (error as Error).name,
				message: (error as Error).message
			}
		);
	});
});
