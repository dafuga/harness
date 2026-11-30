import { test } from 'vitest';
import type { PlannedFile } from '../../src/core/development-tooling/files';
import { godotProjectFiles } from '../../src/templates/game-authoring/godotProject';
import type { ProjectTemplateInput } from '../../src/templates/projects-sessions/project.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'template.game-authoring-godot-project';
const symbol = 'godotProjectFiles';
const threeDInput: ProjectTemplateInput = {
	kind: 'game',
	name: 'terrain-demo',
	dimension: '3d',
	engine: 'godot'
};

function fileContents(files: PlannedFile[], path: string): string {
	const match = files.find((file) => file.path === path);
	expect(match).toBeDefined();
	return match?.contents ?? '';
}

test('Plans the ten files in order', () => {
	const files = godotProjectFiles(threeDInput);
	const paths = files.map((file) => file.path);
	const gitignore = fileContents(files, '.gitignore');

	expect(paths).toEqual([
		'package.json',
		'project.godot',
		'game.tscn',
		'tests/smoke.gd',
		'export_presets.cfg',
		'scripts/godot.ts',
		'.gitignore',
		'README.md',
		'AGENTS.md',
		'.codex/skills/harness/SKILL.md'
	]);
	expect(gitignore).toBe('.godot/\nbuild/\nnode_modules/\n');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'lists-the-ten-project-files-in-order',
			evidence: 'examples-cases',
			file: 'lists-the-ten-project-files-in-order.json'
		},
		[
			{
				name: 'returns the ten scaffold files in order',
				input: threeDInput,
				output: { paths, gitignore }
			}
		]
	);
});

test('Uses a Node3D root for a 3d game', () => {
	const files = godotProjectFiles(threeDInput);
	const scene = fileContents(files, 'game.tscn');
	const smoke = fileContents(files, 'tests/smoke.gd');
	const projectGodot = fileContents(files, 'project.godot');
	const pkg = JSON.parse(fileContents(files, 'package.json')) as { harness: unknown };

	expect(scene).toBe('[gd_scene format=3]\n\n[node name="Game" type="Node3D"]\n');
	expect(smoke).toContain('if not game is Node3D:');
	expect(projectGodot).toContain('config/name="terrain-demo"');
	expect(projectGodot).toContain('run/main_scene="res://game.tscn"');
	expect(pkg.harness).toEqual({ kind: 'game', engine: 'godot', dimension: '3d' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'three-d-uses-node3d-root',
			evidence: 'examples-cases',
			file: 'three-d-uses-node3d-root.json'
		},
		[
			{
				name: 'emits Node3D scene and 3d metadata',
				input: threeDInput,
				output: { scene, harness: pkg.harness }
			}
		]
	);
});

test('Defaults to a 2d Node2D game', () => {
	const input: ProjectTemplateInput = { kind: 'game', name: 'plain', engine: 'godot' };
	const files = godotProjectFiles(input);
	const scene = fileContents(files, 'game.tscn');
	const smoke = fileContents(files, 'tests/smoke.gd');
	const pkg = JSON.parse(fileContents(files, 'package.json')) as { harness: { dimension: string } };

	expect(scene).toBe('[gd_scene format=3]\n\n[node name="Game" type="Node2D"]\n');
	expect(pkg.harness.dimension).toBe('2d');
	expect(smoke).toContain('if not game is Node2D:');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'dimension-defaults-to-2d',
			evidence: 'examples-cases',
			file: 'dimension-defaults-to-2d.json'
		},
		[
			{
				name: 'defaults omitted dimension to 2d Node2D',
				input,
				output: { scene, dimension: pkg.harness.dimension }
			}
		]
	);
});

test('Writes package.json with scripts, tab indent and trailing newline', () => {
	const files = godotProjectFiles(threeDInput);
	const raw = fileContents(files, 'package.json');
	const pkg = JSON.parse(raw) as {
		name: string;
		private: boolean;
		type: string;
		scripts: Record<string, string>;
	};
	const secondLine = raw.split('\n')[1] ?? '';

	expect(pkg.name).toBe('terrain-demo');
	expect(pkg.private).toBe(true);
	expect(pkg.type).toBe('module');
	expect(pkg.scripts).toEqual({
		test: 'bun scripts/godot.ts test',
		build: 'bun run build:native && bun run build:web',
		'build:native': 'bun scripts/godot.ts native',
		'build:web': 'bun scripts/godot.ts web',
		check: 'bun run test && harness audit .'
	});
	expect(raw.endsWith('\n')).toBe(true);
	expect(secondLine.startsWith('\t')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'package-json-scripts-and-format',
			evidence: 'examples-cases',
			file: 'package-json-scripts-and-format.json'
		},
		[{ name: 'formats package.json with tabs and scripts', input: threeDInput, output: pkg }]
	);
});

test('Keeps export presets and runner script independent of the name', () => {
	const otherInput: ProjectTemplateInput = {
		kind: 'game',
		name: 'sky-island',
		dimension: '3d',
		engine: 'godot'
	};
	const first = godotProjectFiles(threeDInput);
	const second = godotProjectFiles(otherInput);
	const fixedPaths = [
		'export_presets.cfg',
		'scripts/godot.ts',
		'AGENTS.md',
		'.codex/skills/harness/SKILL.md'
	];

	for (const path of fixedPaths) {
		expect(fileContents(first, path)).toBe(fileContents(second, path));
	}

	const presets = fileContents(first, 'export_presets.cfg');
	const runner = fileContents(first, 'scripts/godot.ts');
	const firstReadme = fileContents(first, 'README.md');
	const secondReadme = fileContents(second, 'README.md');

	expect(presets).toContain('export_path="build/native/game.zip"');
	expect(presets).toContain('export_path="build/web/index.html"');
	expect(runner).toContain('Choose test, native, or web.');
	expect(firstReadme.split('\n')[0]).toBe('# terrain-demo');
	expect(secondReadme.split('\n')[0]).toBe('# sky-island');
	expect(firstReadme).not.toBe(secondReadme);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'export-presets-and-runner-are-fixed',
			evidence: 'examples-cases',
			file: 'export-presets-and-runner-are-fixed.json'
		},
		[
			{
				name: 'keeps fixed templates identical across project names',
				input: { first: threeDInput, second: otherInput },
				output: {
					fixedPaths,
					firstHeading: firstReadme.split('\n')[0],
					secondHeading: secondReadme.split('\n')[0]
				}
			}
		]
	);
});
