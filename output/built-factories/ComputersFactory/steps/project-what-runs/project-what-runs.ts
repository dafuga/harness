export async function executeProjectWhatRuns(input: Record<string, unknown>): Promise<Record<string, unknown>> {
type Failure = Error & { code: string };
const fail = (code: string, message: string): Failure => {
const err = new Error(message) as Failure;
err.code = code;
return err;
};
const declared: string[] = ["COMPUTER_OFFLINE", "PAUSE_NOT_DELIVERED", "UNAUTHORIZED_SCOPED_ACCESS"];
const recordOf = (value: unknown): Record<string, unknown> | null => {
if (value !== null && typeof value === "object" && !Array.isArray(value)) {
return value as Record<string, unknown>;
}
return null;
};
const textOf = (value: unknown): string => {
if (typeof value === "string") return value;
if (typeof value === "number" || typeof value === "boolean") return String(value);
return "";
};
function inspectActions(value: unknown): void {
if (typeof value === "string") {
const up = value.toUpperCase();
for (const code of declared) {
if (up.includes(code)) throw fail(code, value);
}
return;
}
if (Array.isArray(value)) {
for (const item of value) inspectActions(item);
return;
}
const rec = recordOf(value);
if (!rec) return;
const marker = `${textOf(rec["code"])} ${textOf(rec["error"])} ${textOf(rec["message"])} ${textOf(rec["status"])}`.toUpperCase();
const errVal = rec["error"];
const isError = rec["fatal"] === true || (errVal !== undefined && errVal !== null && errVal !== false && errVal !== "") || rec["status"] === "error" || rec["status"] === "failed" || rec["status"] === "failure";
if (!isError) return;
for (const code of declared) {
if (marker.includes(code)) throw fail(code, textOf(rec["message"]) || textOf(rec["error"]) || code);
}
if (marker.includes("UNAUTHORIZED") || marker.includes("SCOPED")) {
throw fail("UNAUTHORIZED_SCOPED_ACCESS", textOf(rec["message"]) || textOf(rec["error"]) || "UNAUTHORIZED_SCOPED_ACCESS");
}
if (marker.includes("PAUSE")) {
throw fail("PAUSE_NOT_DELIVERED", textOf(rec["message"]) || textOf(rec["error"]) || "PAUSE_NOT_DELIVERED");
}
throw fail("COMPUTER_OFFLINE", textOf(rec["message"]) || textOf(rec["error"]) || "COMPUTER_OFFLINE");
}
inspectActions(input["$actions"]);
if (input["unauthorized"] === true || input["scopedAccess"] === false || input["authorized"] === false || input["hasScopedAccess"] === false) {
throw fail("UNAUTHORIZED_SCOPED_ACCESS", "Scoped access is not authorized");
}
if (input["pauseNotDelivered"] === true || (input["pauseRequested"] === true && input["pauseDelivered"] === false)) {
throw fail("PAUSE_NOT_DELIVERED", "Pause was not delivered");
}
if (input["computerOffline"] === true || textOf(input["computerStatus"]).toLowerCase() === "offline" || textOf(input["status"]).toLowerCase() === "offline") {
throw fail("COMPUTER_OFFLINE", "Computer is offline");
}
const needed: string[] = ["agents", "tests running", "repeating jobs"];
for (const key of needed) {
if (!(key in input) || input[key] === undefined || input[key] === null) {
throw fail("COMPUTER_OFFLINE", `Missing input: ${key}`);
}
}
const computerFields: string[] = ["computer", "computerId", "computer_id", "computerName", "host", "hostname", "machine", "machineId", "machineName", "device", "deviceId", "server"];
const computerOf = (value: unknown): string => {
const rec = recordOf(value);
if (!rec) return "";
for (const field of computerFields) {
const raw = rec[field];
const nested = recordOf(raw);
if (nested) {
for (const sub of ["name", "id", "host", "hostname", "computer", "label"]) {
const subText = textOf(nested[sub]).trim();
if (subText) return subText;
}
continue;
}
const got = textOf(raw).trim();
if (got) return got;
}
return "";
};
type Collected = { computer: string; entry: unknown };
const entryLike = (rec: Record<string, unknown>): boolean => {
const keys: string[] = ["name", "id", "status", "type", "kind", "role", "suite", "schedule", "cron", "command", "agentId", "testId", "jobId"];
for (const k of keys) if (k in rec) return true;
return computerOf(rec) !== "";
};
function collect(value: unknown, inherited: string, out: Collected[]): void {
if (Array.isArray(value)) {
for (const item of value) collect(item, inherited, out);
return;
}
if (value === null || value === undefined) return;
const rec = recordOf(value);
if (!rec) {
const t = textOf(value).trim();
if (t) out.push({ computer: inherited, entry: value });
return;
}
const own = computerOf(rec) || inherited;
const collProps: string[] = ["items", "list", "data", "results", "entries", "agents", "tests running", "tests", "running", "repeating jobs", "jobs", "computers"];
let collProp = "";
for (const p of collProps) {
if (Array.isArray(rec[p])) { collProp = p; break; }
}
if (collProp) {
const arr = rec[collProp] as unknown[];
for (const item of arr) collect(item, own, out);
return;
}
let hasArrayValue = false;
for (const k of Object.keys(rec)) if (Array.isArray(rec[k])) { hasArrayValue = true; break; }
if (hasArrayValue && !entryLike(rec)) {
for (const k of Object.keys(rec)) collect(rec[k], k, out);
return;
}
out.push({ computer: own, entry: rec });
}
const scanEntry = (entry: unknown): void => {
const rec = recordOf(entry);
if (!rec) return;
if (rec["unauthorized"] === true || rec["scopedAccess"] === false || rec["authorized"] === false) {
throw fail("UNAUTHORIZED_SCOPED_ACCESS", "Scoped access is not authorized");
}
if (rec["pauseNotDelivered"] === true || (rec["pauseRequested"] === true && rec["pauseDelivered"] === false)) {
throw fail("PAUSE_NOT_DELIVERED", "Pause was not delivered");
}
};
type Bucket = { computer: string; agents: unknown[]; testsRunning: unknown[]; repeatingJobs: unknown[] };
const buckets = new Map<string, Bucket>();
const bucketFor = (computerRaw: string): Bucket => {
const computer = computerRaw.trim() || "unknown-computer";
let bucket = buckets.get(computer);
if (!bucket) {
bucket = { computer, agents: [], testsRunning: [], repeatingJobs: [] };
buckets.set(computer, bucket);
}
return bucket;
};
const categories: Array<{ key: string; pick: (b: Bucket) => unknown[] }> = [
{ key: "agents", pick: (b) => b.agents },
{ key: "tests running", pick: (b) => b.testsRunning },
{ key: "repeating jobs", pick: (b) => b.repeatingJobs }
];
for (const category of categories) {
const collected: Collected[] = [];
collect(input[category.key], "", collected);
for (const item of collected) {
scanEntry(item.entry);
category.pick(bucketFor(item.computer)).push(item.entry);
}
}
const sorted = [...buckets.values()].sort((a, b) => (a.computer < b.computer ? -1 : a.computer > b.computer ? 1 : 0));
const whatRunsOnEach = sorted.map((b) => ({
computer: b.computer,
agents: b.agents,
"tests running": b.testsRunning,
"repeating jobs": b.repeatingJobs,
counts: {
agents: b.agents.length,
"tests running": b.testsRunning.length,
"repeating jobs": b.repeatingJobs.length,
total: b.agents.length + b.testsRunning.length + b.repeatingJobs.length
},
summary: `${b.computer}: ${b.agents.length} agent(s), ${b.testsRunning.length} test(s) running, ${b.repeatingJobs.length} repeating job(s)`
}));
return { "what-runs-on-each": whatRunsOnEach };
}