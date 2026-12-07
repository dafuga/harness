import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

/** HubNewReminderDialog (he9hr8, run-OXNYjO): TextInput (e160 wrapper) + TextInput input (e161 inner input). */
const reminderElements: Elements = [
	{
		id: 'e152',
		parent: '-',
		tag: 'section',
		role: 'dialog',
		label: 'New reminder',
		text: '',
		size: '560x500',
		rect: { x: 440, y: 120, width: 560, height: 500 },
		painted: true,
		trimmed: false
	},
	{
		id: 'e158',
		parent: 'e152',
		tag: 'label',
		role: '',
		label: '',
		text: '',
		size: '512x72',
		rect: { x: 465, y: 181, width: 510, height: 70 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e159',
		parent: 'e158',
		tag: 'span',
		role: '',
		label: '',
		text: 'Title',
		size: '512x24',
		rect: { x: 465, y: 181, width: 510, height: 20 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e160',
		parent: 'e158',
		tag: 'span',
		role: '',
		label: '',
		text: '',
		size: '512x48',
		rect: { x: 465, y: 206, width: 510, height: 45 },
		painted: true,
		style: 'bg:rgb(255, 255, 255);fg:rgb(26, 35, 48);border:rgb(117, 82, 0)',
		trimmed: false
	},
	{
		id: 'e161',
		parent: 'e160',
		tag: 'input',
		role: '',
		label: '',
		text: '',
		size: '488x24',
		rect: { x: 478, y: 217, width: 484, height: 23 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e162',
		parent: 'e152',
		tag: 'div',
		role: '',
		label: '',
		text: '',
		size: '512x72',
		rect: { x: 465, y: 266, width: 510, height: 70 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e163',
		parent: 'e162',
		tag: 'label',
		role: '',
		label: '',
		text: '',
		size: '248x72',
		rect: { x: 465, y: 266, width: 249, height: 70 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e164',
		parent: 'e163',
		tag: 'span',
		role: '',
		label: '',
		text: 'Date',
		size: '248x24',
		rect: { x: 465, y: 266, width: 249, height: 20 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e165',
		parent: 'e163',
		tag: 'span',
		role: '',
		label: '',
		text: '',
		size: '248x48',
		rect: { x: 465, y: 292, width: 249, height: 44 },
		painted: true,
		style: 'bg:rgb(255, 255, 255);fg:rgb(26, 35, 48);border:rgb(178, 184, 191)',
		trimmed: false
	},
	{
		id: 'e166',
		parent: 'e165',
		tag: 'input',
		role: '',
		label: '',
		text: '',
		size: '200x24',
		rect: { x: 478, y: 302, width: 197, height: 24 },
		painted: false,
		trimmed: false
	}
];

describe('wh76q8 HubNewReminderDialog (run-OXNYjO): duplicate shared-part reuse entries', () => {
	test('checkDesignPlan rejects duplicate shared entries reusing TextInput (TextInput + TextInput input)', () =>
		withTempRepo(async ({ root }) => {
			const run = join(root, 'run-dup-shared-reuse');
			await mkdir(run, { recursive: true });
			const board = tinyPng(1440, 900);
			const s1 = tinyPng(518, 53);
			const s6 = tinyPng(492, 31);
			await writeFile(join(run, 'artboard-0.png'), board);
			await writeFile(join(run, 'shared-1.png'), s1);
			await writeFile(join(run, 'shared-6.png'), s6);
			await writeFile(join(run, 'elements.json'), JSON.stringify(reminderElements));
			const tableText = [
				'Non-visual modules',
				'/artboard-0.png)',
				'/shared-1.png)',
				'/shared-6.png)'
			].join('\n');
			await writeFile(join(run, 'plan.txt'), tableText + '\n');
			const visual: Visual[] = [
				{
					name: 'HubNewReminderDialog',
					image: 'artboard-0.png',
					sha256: sha(board),
					elementIds: [],
					verdict: 'OK',
					model: 'code',
					reason: 'ok'
				},
				{
					name: 'TextInput',
					image: 'shared-1.png',
					sha256: sha(s1),
					elementIds: ['e160'],
					verdict: 'OK',
					model: 'claude-haiku-5-5',
					reason: 'ok'
				},
				{
					name: 'TextInput input',
					image: 'shared-6.png',
					sha256: sha(s6),
					elementIds: ['e161'],
					verdict: 'OK',
					model: 'code',
					reason: 'ok'
				}
			];
			const plan = {
				pictures: [
					{
						name: 'HubNewReminderDialog',
						file: 'artboard-0.png',
						x: 0,
						y: 0,
						width: 1440,
						height: 900,
						sha256: sha(board)
					},
					{
						name: 'TextInput',
						file: 'shared-1.png',
						x: 461,
						y: 202,
						width: 518,
						height: 53,
						sha256: sha(s1)
					},
					{
						name: 'TextInput input',
						file: 'shared-6.png',
						x: 474,
						y: 213,
						width: 492,
						height: 31,
						sha256: sha(s6)
					}
				],
				main: [{ name: 'HubNewReminderDialog', image: 'artboard-0.png' }],
				shared: [
					{
						name: 'TextInput',
						image: 'shared-1.png',
						decision: 'reuse',
						designMatch: 'TextInput',
						usedBy: ['New reminder form']
					},
					{
						name: 'TextInput input',
						image: 'shared-6.png',
						decision: 'reuse',
						designMatch: 'TextInput',
						usedBy: ['TextInput', 'New reminder form']
					}
				],
				data: [],
				generation: {
					steps: [
						{ stage: 'data', costUsd: 0 },
						{ stage: 'main', costUsd: 0 },
						{ stage: 'shared', costUsd: 0 }
					],
					costUsd: 0
				}
			};
			await expect(checkDesignPlan(run, plan, tableText, visual)).rejects.toThrow(
				/duplicate.*TextInput|reuse.*TextInput/i
			);
		}));
});
