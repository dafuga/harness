import {
	blobAt,
	blobSource,
	extractDestructuredProps,
	extractPinnedHeader,
	gitLocalRead,
	invalidTargetApi,
	parsePreparedTargets,
	typeResolver
} from './factoryRunUiTargetApiGit';
import { uiInstance, uiProps } from './factoryUiProps';
import { reminderFacts, sameReminderApi } from './factoryUiReminderApi';
import { reviewedProps } from './factoryUiReviewedProps';

export function readFacts(
	root: string,
	planCommit: string,
	prepared: unknown,
	allowMissingSiblingTypes = false
) {
	const paths = parsePreparedTargets(prepared);
	if (typeof planCommit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(planCommit))
		invalidTargetApi('invalid planCommit');
	const head = gitLocalRead(root, 'rev-parse', '--verify', planCommit + '^{commit}')
		.toString()
		.trim();
	if (head !== planCommit) invalidTargetApi(`unverified commit ${planCommit}`);
	const resolve = typeResolver(root, planCommit);
	const facts = [];
	for (const [path, info] of paths) {
		if (info.replacedPage) continue;
		const blob = blobAt(root, planCommit, path);
		if (!blob) continue;
		const source = gitLocalRead(root, 'cat-file', 'blob', blob);
		const text = new TextDecoder('utf-8', { fatal: true }).decode(source);
		const load = (file: string) =>
			blobSource(root, planCommit, file) ?? invalidTargetApi(`missing type file ${file}`);
		const reminder = reminderFacts(path, text, load);
		if (reminder) {
			facts.push({ path, componentName: info.componentName, blob, ...reminder });
			continue;
		}
		let props: ReturnType<typeof uiProps>;
		try {
			props = uiProps(text, false, resolve, path);
		} catch (err) {
			const fallback = allowMissingSiblingTypes ? extractDestructuredProps(text) : undefined;
			if (!fallback) {
				const reason = err instanceof Error ? err.message : 'unsupported prop contract';
				invalidTargetApi(`${path}: ${reason}`);
			}
			props = fallback;
		}
		const declaration = extractPinnedHeader(text);
		facts.push({ path, componentName: info.componentName, blob, props, ...(declaration ? { declaration } : {}) });
	}
	if (JSON.stringify(facts).length > 65536) invalidTargetApi('target API facts exceed 64KB');
	return { facts, resolve };
}

/** prepared must be the verified target:prepare output, never command or model input. */
export function readUiTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		return readFacts(root, planCommit, prepared, false).facts;
	} catch (err) {
		if (err instanceof Error && (err as { code?: string }).code === 'INVALID_BUILD_REQUEST') throw err;
		return invalidTargetApi(err instanceof Error ? err.message : undefined);
	}
}

/** Read-only catalog context for reused components (falls back to destructured $props names if sibling .types.ts was not committed). */
export function readReusedTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		return readFacts(root, planCommit, prepared, true).facts;
	} catch (err) {
		if (err instanceof Error && (err as { code?: string }).code === 'INVALID_BUILD_REQUEST') throw err;
		return invalidTargetApi(err instanceof Error ? err.message : undefined);
	}
}

function compatible(original: ReturnType<typeof uiProps>, candidate: ReturnType<typeof uiProps>) {
	const next = new Map(candidate.map((prop) => [prop.name, prop]));
	for (const prior of original) {
		const found = next.get(prior.name);
		if (found?.type !== prior.type || found.optional !== prior.optional) return false;
		next.delete(prior.name);
	}
	return [...next.values()].every((prop) => prop.optional);
}

export function checkGeneratedTargetApi(
	root: string,
	target: ReturnType<typeof readUiTargetApis>[number],
	source: string,
	resolve: ReturnType<typeof typeResolver>
) {
	const prior = () => uiInstance(gitLocalRead(root, 'cat-file', 'blob', target.blob).toString());
	if (sameReminderApi(target.path, prior, source)) return;
	const reviewed = reviewedProps(target.path, source, target.blob);
	if (reviewed && reviewed.length !== target.props.length) invalidTargetApi();
	const fields = reviewed ?? uiProps(source, true, resolve, target.path);
	if (!compatible(target.props, fields)) invalidTargetApi();
}

export function expectedPinnedApiHint(fact: {
	props: Array<{ name: string; optional?: boolean; type: string }>;
	declaration?: string;
}): string {
	const sig = fact.props.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join('; ');
	return fact.declaration
		? `expected exact declaration: ${fact.declaration}`
		: `expected exact $props declaration: let { ${fact.props.map((p) => p.name).join(', ')} }: { ${sig} } = $props();`;
}
