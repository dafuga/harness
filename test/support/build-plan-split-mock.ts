import type { DesignPicture } from '../../src/commands/development-tooling/build-command/designPlanPictures';
import type { Row } from '../../src/commands/development-tooling/build-command/reviewDesignCrops.types';

export interface RecordedPlanCall {
	cli: string;
	model: string;
	effort: string;
	prompt: string;
	images: Buffer[];
}

export function classifyPlanPrompt(prompt: string): string {
	if (/match each planned non-visual code module/i.test(prompt)) return 'data-match';
	if (/Step 1\./.test(prompt)) return 'data';
	if (/Step 2\./.test(prompt)) return 'main';
	if (/Step 3\./.test(prompt)) return 'shared';
	if (/Select rendered elements/.test(prompt)) return 'elements';
	if (/Inspect each crop/.test(prompt)) return 'vision-check';
	return 'unknown';
}

function answerDataPrompt(prompt: string) {
	const needsRepo = prompt.includes('Existing repo modules:');
	const meta = (
		item: { name: string; description: string; usedBy: string[] },
		repoPath: string,
		status: 'exists' | 'changes' | 'new'
	) => (needsRepo ? { ...item, repoPath, status } : item);
	if (prompt.includes('openai.com')) {
		return {
			data: [
				meta(
					{ name: 'Running browser sessions source', description: 'Reads linked computers and supplies active private browser sessions.', usedBy: ['Running browsers'] },
					'packages/hub/src/services/networking-security/LinkedHomeService.ts',
					'changes'
				),
				meta(
					{ name: 'Hub Home reading store', description: 'Starts and refreshes the signed-in Hub Home reading snapshot.', usedBy: ['Running browsers'] },
					'packages/hub/src/components/projects-sessions/hubHomeReading.ts',
					'exists'
				)
			]
		};
	}
	if (prompt.includes('github.com')) {
		return {
			data: [
				meta({ name: 'Running-session filter and sort helper', description: 'Keeps running sessions including idle ones and orders them newest first.', usedBy: ['Running browsers'] }, 'NEW', 'new'),
				meta({ name: 'Open viewer controller', description: 'Opens the private browser viewer for the selected session.', usedBy: ['Browser session card'] }, 'NEW', 'new')
			]
		};
	}
	return {
		data: [
			meta({ name: 'Session display formatting helper', description: 'Formats start time, idle duration, address, and summary count.', usedBy: ['Browser session card', 'Private browsers page'] }, 'NEW', 'new')
		]
	};
}

function answerDataMatchPrompt(prompt: string) {
	const match = /Modules to match:\s*(\[[\s\S]*?\])\n/.exec(prompt);
	const items = match
		? (JSON.parse(match[1]) as { name: string; description: string; usedBy: string[] }[])
		: [];
	return {
		data: items.map((item) => {
			if (item.name.includes('sessions source'))
				return { ...item, repoPath: 'packages/hub/src/services/networking-security/LinkedHomeService.ts', status: 'changes' as const };
			if (item.name.includes('reading store'))
				return { ...item, repoPath: 'packages/hub/src/components/projects-sessions/hubHomeReading.ts', status: 'exists' as const };
			return { ...item, repoPath: 'NEW', status: 'new' as const };
		})
	};
}

function answerMainPrompt(prompt: string) {
	const sections: { name: string; description: string }[] = [];
	if (prompt.includes('Private browsers') && prompt.includes('openai.com'))
		sections.push({ name: 'Running browsers', description: 'List of active private browser sessions running across linked computers.' });
	else if (prompt.includes('github.com'))
		sections.push({ name: 'Running browsers', description: 'Additional active private browser session cards.' });
	if (prompt.includes('3 running'))
		sections.push({ name: 'Running summary footer', description: 'Quiet status line showing total running sessions hidden on their Macs.' });
	return { sections };
}

function answerSharedPrompt(prompt: string) {
	if (prompt.includes('openai.com')) {
		return {
			components: [
				{ name: 'Action button', description: 'Primary or secondary action button such as Open viewer.', usedBy: ['Running browsers'], decision: 'reuse' as const, library: 'Action button' },
				{ name: 'Status pill', description: 'Compact live or idle session status badge.', usedBy: ['Running browsers'], decision: 'reuse' as const, library: 'Status pill' }
			]
		};
	}
	return {
		components: [
			{ name: 'Action button', description: 'Action button repeated in subsequent cards.', usedBy: ['Running browsers'], decision: 'reuse' as const, library: 'Action button' },
			{ name: 'Browser session card', description: 'Repeated card displaying one running browser session and its metadata.', usedBy: ['Running browsers'], decision: 'new' as const, library: '' }
		]
	};
}

export function answerPlanCall(req: RecordedPlanCall) {
	const kind = classifyPlanPrompt(req.prompt);
	if (kind === 'data') return answerDataPrompt(req.prompt);
	if (kind === 'data-match') return answerDataMatchPrompt(req.prompt);
	if (kind === 'main') return answerMainPrompt(req.prompt);
	if (kind === 'shared') return answerSharedPrompt(req.prompt);
	throw new Error('Unexpected plan call: ' + req.prompt.slice(0, 120));
}

function fakePngB64(width: number, height: number) {
	const buf = Buffer.alloc(24);
	buf.writeUInt32BE(Math.max(1, Math.round(width)), 16);
	buf.writeUInt32BE(Math.max(1, Math.round(height)), 20);
	return buf.toString('base64');
}

export function fakeCropPage() {
	return {
		setViewportSize: async () => {},
		setContent: async () => {},
		screenshot: async () => Buffer.from('png'),
		evaluate: async (_fn: unknown, arg?: unknown) => {
			if (arg && typeof arg === 'object' && 'src' in (arg as Record<string, unknown>)) {
				const rect = (arg as { rect?: { width: number; height: number } }).rect ?? { width: 640, height: 320 };
				return { data: fakePngB64(rect.width, rect.height), scale: 1 };
			}
			return true;
		}
	};
}

export function makePlanRows(names: string[], picture: DesignPicture): Row[] {
	return names.map((name, i) => ({
		name,
		description: 'Planned part ' + name,
		file: i < 2 ? `main-${i}.png` : `shared-${i - 2}.png`,
		ids: [],
		separate: false,
		boxes: [{ x: 0, y: 0, width: 100, height: 40 }],
		picture: { ...picture, name, file: i < 2 ? `main-${i}.png` : `shared-${i - 2}.png` },
		reason: '',
		model: '',
		ok: false,
		problem: 'empty',
		priorFailures: [],
		crowded: [],
		retries: []
	}));
}
