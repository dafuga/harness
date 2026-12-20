import { z } from 'zod';
import type { PrototypeDesign, PrototypePage } from './prototypeSchema';
import type { Scenario } from './prototypeTemporal.types';

const label = z
	.string()
	.trim()
	.min(1)
	.max(240)
	.regex(/^(?!.*(?:<|https?:\/\/|javascript:))/is);
const step = z.strictObject({
	state: label,
	who: z.enum(['host', 'guest', 'event']),
	text: label,
	overlay: label.optional(),
	dur: z.number().positive().max(20).optional(),
	at: z.number().min(0).max(600).optional(),
	hold: z.boolean().optional()
});
const steps = z.array(step).min(1).max(10);
const branch = z.strictObject({ label, steps, outcome: label });
const scenario = z.strictObject({
	kind: z.enum(['chat', 'call', 'video', 'sequence']),
	title: label,
	host: label,
	guest: label,
	steps,
	prompt: label,
	branches: z.array(branch).min(2).max(4)
});
export const timelineSchema = z.array(scenario).min(1).max(4);

export const temporalDirections = [
	'For a conversation, phone call, chat, video, tutorial, changing session or other experience played over time include page.timeline with one to three short fictional scenarios. Omit timeline on static pages, including static calendars.',
	'Give each scenario two named fictional speakers host and guest, 2-4 opening steps, a decision prompt and 2-4 distinct branches with replies, changing screen states and different outcomes. Include an awkward path. No real people, numbers, messages or links.',
	'Each step needs short state label, who (host, guest or event), text. Optional overlay is a visible notice for just that step. Video uses seconds at, dur, hold. Keep ordinary sections as supporting records.'
].join(' ');

export function requiresPlayback(request: string) {
	const idea = request.replace(
		/\b(?:API|function|method|system|RPC) calls?\b|\bcall to action\b/gi,
		''
	);
	return (
		/\b(chats?|chatbots?|conversations?|calls?|dialogues?|videos?|playback|role[ -]?play|over time|time[ -]?lapse|step[ -]by[ -]step|live sessions?|timed sequences?|voicemails?|messaging|voice notes?|screen recordings?)\b/i.test(
			idea
		) &&
		!/\b(?:static only|no playback|without playback|no timeline|no player|remove (?:the )?(?:timeline|player))\b/i.test(
			request
		)
	);
}

// The built factory reviews sections. Include the complete scenario in the comparison
// so even a dialogue-only edit participates in the same approval and changed-page checks.
export function reviewInput(design: PrototypeDesign) {
	return {
		...design,
		pages: design.pages.map(({ timeline, ...page }) => {
			if (!timeline) return page;
			const records = timeline.map((scene) => ({
				title: scene.title,
				project: design.title,
				meta: scene.kind,
				action: 'Play',
				detail: JSON.stringify(scene)
			}));
			return {
				...page,
				sections: [...page.sections, { title: 'Timeline', view: 'temporal-v1', records }]
			};
		})
	};
}

function lines(steps: Scenario['steps']) {
	return steps.map(({ who, overlay, ...rest }) => ({
		...rest,
		...(who === 'event' ? {} : { who }),
		overlays: overlay ? [overlay] : []
	}));
}
function media(scene: Scenario) {
	if (scene.kind !== 'video') return {};
	let duration = 0;
	for (const branch of scene.branches) {
		let time = 0;
		for (const s of [...scene.steps, ...branch.steps]) {
			time = (s.at ?? time) + (s.hold ? 0 : (s.dur ?? 3));
			duration = Math.max(duration, time);
		}
	}
	return { media: { kind: 'mock', duration: Math.max(1, duration) } };
}
export function conversations(page: PrototypePage) {
	return page.timeline?.map((scene, i) => {
		const options = scene.branches.map(({ label }, n) => ({
			id: 'option' + n,
			label,
			to: 'path' + n
		}));
		const paths = scene.branches.map(({ steps, outcome }, n) => [
			options[n].to,
			{ steps: lines(steps), end: { label: outcome, tone: 'plain' } }
		]);
		return {
			id: 'scene' + i,
			title: scene.title,
			summary: scene.kind,
			speakers: { host: { name: scene.host }, guest: { name: scene.guest, side: 'right' } },
			...media(scene),
			start: 'opening',
			segments: {
				opening: { steps: lines(scene.steps), choice: { prompt: scene.prompt, options } },
				...Object.fromEntries(paths)
			}
		};
	});
}

export const timelinePart = {
	name: 'Timeline',
	responsibility:
		'Play mock sessions and pause for choices. Redraw from context after seeking or changing branches.',
	inputs: 'Validated conversations, stage, state, overlay and time callbacks',
	outputs: 'Current state, path, media time, choice and outcome',
	errors: 'Reject invalid paths before playback. Return to the choice to try another answer.',
	reads: 'Embedded data-temporal-design JSON',
	writes: 'Local playback position only',
	recommendation:
		'Reuse TimelinePlayer 1.0.0 from designs/prototype-player/1.0.0 with a page-specific stage.',
	sources: []
};
