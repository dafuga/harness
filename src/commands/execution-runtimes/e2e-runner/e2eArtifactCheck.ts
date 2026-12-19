import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { E2eVideoValidationResult, FfprobeRunner } from './e2eRunner.types';

const execFileAsync = promisify(execFile);
const MAX_WEBM_BYTES = 64 * 1024 * 1024;

async function defaultFfprobe(filePath: string): Promise<string> {
	const { stdout } = await execFileAsync('ffprobe', [
		'-v',
		'error',
		'-show_entries',
		'format=format_name:stream=codec_type',
		'-of',
		'json',
		filePath
	]);
	return stdout;
}

function hasValidWebmStreams(rawJson: string): boolean {
	const parsed = JSON.parse(rawJson) as {
		format?: { format_name?: string };
		streams?: Array<{ codec_type?: string }>;
	};
	const formatName = parsed.format?.format_name ?? '';
	const hasVideo = (parsed.streams ?? []).some((s) => s.codec_type === 'video');
	return formatName.includes('webm') && hasVideo;
}

/** Validate a WebM artifact size (< 64 MiB), container format, and video stream via ffprobe. */
export async function validateWebmArtifact(
	filePath: string,
	probe: FfprobeRunner = defaultFfprobe
): Promise<E2eVideoValidationResult> {
	const info = await stat(filePath);
	if (info.size === 0) {
		return { ok: false, path: filePath, sizeBytes: 0, reason: 'Empty video file.' };
	}
	if (info.size > MAX_WEBM_BYTES) {
		return {
			ok: false,
			path: filePath,
			sizeBytes: info.size,
			reason: `Video exceeds 64 MiB limit (${info.size} bytes).`
		};
	}
	try {
		if (!hasValidWebmStreams(await probe(filePath))) {
			return {
				ok: false,
				path: filePath,
				sizeBytes: info.size,
				reason: 'File is not a valid WebM video stream.'
			};
		}
		return { ok: true, path: filePath, sizeBytes: info.size };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			path: filePath,
			sizeBytes: info.size,
			reason: `ffprobe failed: ${message}`
		};
	}
}

/** Find and validate feature-delivery.webm and videos/*.webm in an artifacts directory. */
export async function findAndValidateVideos(
	artifactsDir: string,
	probe: FfprobeRunner = defaultFfprobe
): Promise<E2eVideoValidationResult[]> {
	const candidates: string[] = [];
	const deliveryPath = join(artifactsDir, 'feature-delivery.webm');
	try {
		await stat(deliveryPath);
		candidates.push(deliveryPath);
	} catch {
		// no delivery video
	}
	try {
		const entries = await readdir(join(artifactsDir, 'videos'));
		for (const entry of entries.sort()) {
			if (entry.endsWith('.webm')) candidates.push(join(artifactsDir, 'videos', entry));
		}
	} catch {
		// no videos subdirectory
	}
	const results: E2eVideoValidationResult[] = [];
	for (const candidate of candidates) {
		results.push(await validateWebmArtifact(candidate, probe));
	}
	return results;
}
