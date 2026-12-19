// @harness-uid u_kw7hf3onif
import { checkReference, referencePath } from './designReference';
import { createHash } from 'node:crypto';
import type { FactoryLoadedStep } from '../factory-command/factoryRunLoad.types';
import { designInstructions, frameDesign, loadSharedShell } from './designSharedShell';

import { checkSnapshot } from './designHubSnapshot';
const devices = [
	['desktop', 1440, 900],
	['tablet', 768, 1024],
	['phone', 390, 844]
] as const;

function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function documentFields(html: string) {
	const title = html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
	const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? '';
	return { title, body };
}

function checkDocument(html: string, device: string, hub: boolean) {
	const { title, body } = documentFields(html);
	const text = body.replace(/<[^>]+>/g, '').trim();
	if (
		!title ||
		!text ||
		!/^\s*<!doctype html>/i.test(html) ||
		!/<head\b/i.test(html) ||
		!/<meta\s+charset=/i.test(html)
	)
		fail('SELF_CHECK_NOT_CLEAN', device + ' needs a complete document with a title and content');
	if (device === 'phone' && !/<meta\s+name=["']?viewport/i.test(html))
		fail('SELF_CHECK_NOT_CLEAN', 'Missing phone viewport');
	if (hub) checkHub(body, device);
	return title;
}

function checkHub(body: string, device: string) {
	const main = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
	if (!main?.replace(/<[^>]+>/g, '').trim())
		fail('SELF_CHECK_NOT_CLEAN', device + ' has no main content');
	for (const marker of ['data-brand-mark="modular-h"', 'class="hs-sidebar"', 'class="hs-tabbar"'])
		if (!body.includes(marker))
			fail('SELF_CHECK_NOT_CLEAN', device + ' lacks shared Hub shell ' + marker);
}

function checkDesign(input: Record<string, unknown>, shell: ReturnType<typeof loadSharedShell>) {
	const rendered = devices.flatMap(([device, width, height]) => {
		const html = input[device + '-html'],
			artboard = input[device + '-artboard'];
		if (typeof html !== 'string' || typeof artboard !== 'string' || !artboard.trim())
			fail('INVALID_REQUEST', 'Missing ' + device + ' artboard');
		const title = checkDocument(html, device, !!shell?.layout);
		if (shell?.snapshot) checkSnapshot(shell.snapshot, html);
		return ['light', 'dark'].map((theme) => {
			const themed = html.replace(
				/<html\b([^>]*)>/i,
				(_, attrs) =>
					'<html' +
					attrs.replace(/\sdata-theme=["'][^"']*["']/gi, '') +
					' data-theme="' +
					theme +
					'">'
			);
			const checksum = createHash('sha256').update(themed).digest('hex');
			return {
				device,
				width,
				height,
				theme,
				title,
				artboard,
				html: themed,
				checksum,
				'html-length': themed.length
			};
		});
	});
	return { 'rendered-artboards': rendered, 'structural-problems': [] };
}

function drawStep(root: string, loaded: FactoryLoadedStep, device: string) {
	const execute = loaded.fn;
	loaded.fn = async (input, deps) => {
		const shell = loadSharedShell(root, input);
		if (!shell) return execute(input, deps);
		const { model } = deps as { model: (r: Record<string, unknown>) => Promise<unknown> };
		const requestModel = async (request: { prompt: string; facts: Record<string, unknown> }) => {
			const facts = { ...request.facts };
			if (typeof input.goal === 'string' && input.goal.trim()) facts.goal = input.goal;
			if (typeof facts['desktop-html'] === 'string')
				facts['desktop-html'] = pageContent(facts['desktop-html']);
			return model({
				...request,
				facts,
				prompt: [
					request.prompt,
					designInstructions(shell),
					facts.goal
						? 'Follow facts.goal as the design brief. Do not invent other workflows, navigation or features.'
						: ''
				].join('\n')
			});
		};
		const result = (await execute(input, { ...Object(deps), model: requestModel })) as Record<
			string,
			unknown
		>;
		const key = device + '-html';
		if (typeof result[key] !== 'string') fail('INVALID_REQUEST', 'Missing ' + key);
		const dimensions = devices.find(([name]) => name === device)!;
		return {
			...result,
			[key]: frameDesign(shell, result[key], dimensions[1] + 'x' + dimensions[2])
		};
	};
}

// Keep the shared CSS in the saved document, out of repeated text-model context.
function pageContent(html: string) {
	if (html.includes('<style data-hub=')) {
		const style = html.match(/<style>@scope \(\.design-component\)\{([\s\S]*?)\}<\/style>/)?.[1];
		const body = html.match(
			/<div class="design-component">([\s\S]*?)<\/div><!-- END COMPONENT -->/
		)?.[1];
		return '<style>' + style + '</style>' + body;
	}
	return html.replace(
		/<style>\/\* @harness-uid[\s\S]*?@scope \(\.design-page\)\{/,
		'<style>@scope (.design-page){'
	);
}

function prepareReview(loaded: FactoryLoadedStep) {
	const execute = loaded.fn;
	loaded.fn = async (input, deps) => {
		const boards = input['rendered-artboards'];
		if (!Array.isArray(boards)) return execute(input, deps);
		const compact = boards.map((board) =>
			typeof board?.html === 'string' ? { ...board, html: pageContent(board.html) } : board
		);
		return execute({ ...input, 'rendered-artboards': compact }, deps);
	};
}

function hasReviewIssues(report: Record<string, unknown>) {
	if (
		Array.isArray(report.artboards) &&
		report.artboards.some(
			(board) =>
				!board ||
				board.passed === false ||
				board.clean === false ||
				(Boolean(board.status) && !['clean', 'passed', 'ok'].includes(board.status)) ||
				(Array.isArray(board.issues) && board.issues.length)
		)
	)
		return true;
	return (
		[report.issues, report['structural-problems']].some(
			(list) => Array.isArray(list) && list.length > 0
		) ||
		(report.status !== undefined && report.status !== 'clean')
	);
}

function mayRedraw(root: string, input: Record<string, unknown>) {
	return !loadSharedShell(root, input)?.snapshot && !referencePath(root, input);
}

// A clean review must save the checked document, never a fresh model copy of the shell.
function preserveReviewedSnapshot(root: string, loaded: FactoryLoadedStep) {
	const execute = loaded.fn;
	loaded.fn = async (input, deps) => {
		const report = input['self-check-report'] as Record<string, unknown> | undefined;
		if (
			!report ||
			!(report.clean === true || report.passed === true || report.status === 'clean') ||
			report.clean === false ||
			report.passed === false ||
			hasReviewIssues(report)
		) {
			if (mayRedraw(root, input)) return execute(input, deps);
			fail('SELF_CHECK_NOT_CLEAN', 'Resolve the Hub review findings before saving.');
		}
		checkDesign(input, loadSharedShell(root, input));
		await checkReference(root, input, devices);
		return { 'revised-artboards': [], 'revised-html': input['desktop-html'] };
	};
}

export function prepareDesignStep(
	name: string,
	root: string,
	id: string,
	loaded: FactoryLoadedStep
) {
	if (name !== 'UIDesignFactory') return loaded.model?.reply;
	const device = id.match(/^draw-(desktop|tablet|phone)-artboard$/)?.[1];
	if (device) drawStep(root, loaded, device);
	if (id === 'run-self-check') {
		const execute = loaded.fn;
		loaded.fn = async (input, deps) => {
			// Keep the built step's admission, budget, mock and browser checks. The command owns page structure.
			await execute({ ...input, continueOnError: true }, deps);
			const checked = checkDesign(input, loadSharedShell(root, input));
			await checkReference(root, input, devices);
			return checked;
		};
	}
	if (id === 'redraw-problem-layouts') preserveReviewedSnapshot(root, loaded);
	if (id === 'ai-vision-review') prepareReview(loaded);
	return device ? { [device + '-html']: '', [device + '-artboard']: '' } : loaded.model?.reply;
}
