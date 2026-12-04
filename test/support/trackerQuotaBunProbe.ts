/** Runs under Bun, the Tracker release runtime: reads sample transcripts and prints the counts. */
import { readQuotaTranscriptUsage } from '../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';

const { roots, owners, at } = JSON.parse(process.argv[2] ?? '{}');
console.log(JSON.stringify(await readQuotaTranscriptUsage(roots, new Map(owners), at)));
