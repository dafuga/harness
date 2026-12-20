type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function asRecord(v: unknown): Rec | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  return v as Rec;
}
function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}
function pauseNotDelivered(rec: Rec | null): boolean {
  if (!rec) return false;
  if (rec['pauseDelivered'] === false) return true;
  if (rec['pauseAcknowledged'] === false) return true;
  const pause = asRecord(rec['pause']);
  if (pause && (pause['delivered'] === false || pause['acknowledged'] === false)) return true;
  const desired = str(rec['desiredStatus'] || rec['desiredState']);
  if (desired === 'paused' && str(rec['status']) !== 'paused') return true;
  return false;
}
export async function executeDetermineAvailability(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') fail('COMPUTER_OFFLINE', 'Needed inputs are missing.');
  const cardsRaw = input['computer-cards'] ?? input['computerCards'];
  const runsRaw = input['what-runs-on-each'] ?? input['whatRunsOnEach'];
  if (!Array.isArray(cardsRaw)) fail('COMPUTER_OFFLINE', 'Input computer-cards is missing or is not an array.');
  if (!Array.isArray(runsRaw)) fail('COMPUTER_OFFLINE', 'Input what-runs-on-each is missing or is not an array.');
  const cards = cardsRaw as unknown[];
  const runs = runsRaw as unknown[];
  const normalized: { entry: Rec; comp: Rec }[] = [];
  for (const raw of cards) {
    const entry = asRecord(raw);
    if (!entry) continue;
    const comp = asRecord(entry['computer']) ?? entry;
    normalized.push({ entry: entry, comp: comp });
  }
  if (normalized.length === 0) fail('COMPUTER_OFFLINE', 'No computers were supplied.');
  for (const item of normalized) {
    const entry = item.entry;
    const comp = item.comp;
    const scoped = asRecord(comp['scopedRecord']) ?? asRecord(entry['scopedRecord']);
    if (scoped) {
      if (scoped['authorized'] === false) fail('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access is not authorized for this computer.');
      const access = str(scoped['access']);
      if (access !== '' && access !== 'granted') fail('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was not granted for this computer.');
    }
    if (pauseNotDelivered(comp) || pauseNotDelivered(entry)) fail('PAUSE_NOT_DELIVERED', 'A pause request was not delivered to this computer.');
  }
  for (const item of normalized) {
    const comp = item.comp;
    const statusLc = str(comp['status']).toLowerCase();
    const stopsAnswering = comp['reachable'] === false || comp['responding'] === false || statusLc === 'unreachable' || statusLc === 'no-response' || (comp['online'] === false && statusLc !== 'offline' && statusLc !== 'paused' && statusLc !== 'draining');
    if (stopsAnswering) fail('COMPUTER_OFFLINE', 'A computer stopped answering, so old readings are not returned.');
  }
  const availability: Rec[] = [];
  for (const item of normalized) {
    const entry = item.entry;
    const comp = item.comp;
    const id = str(comp['id'] || entry['computerId'] || entry['id']);
    const name = str(comp['name']) || str(comp['hostname']) || id || 'Computer';
    const hostname = str(comp['hostname']);
    const statusLc = str(comp['status']).toLowerCase();
    let state = 'offline';
    if (statusLc === 'draining') state = 'draining';
    else if (statusLc === 'paused') state = 'paused';
    else if (statusLc === 'offline') state = 'offline';
    else if (statusLc === 'online' || comp['online'] === true) state = 'online';
    const takesWork = state === 'online';
    let summary = name + ' is offline and cannot take work.';
    if (state === 'online') summary = name + ' is online and can take work.';
    else if (state === 'draining') summary = name + ' is draining: finishing current work and not taking new work.';
    else if (state === 'paused') summary = name + ' is paused and cannot take work until resumed.';
    const out: Rec = { id: id, name: name, hostname: hostname, status: state, state: state, online: comp['online'] === true, takesWork: takesWork, summary: summary };
    const keys = [id, name, hostname];
    for (const rawRun of runs) {
      const run = asRecord(rawRun);
      if (!run) continue;
      const runComputer = str(run['computer']);
      if (runComputer === '' || keys.indexOf(runComputer) === -1) continue;
      if (pauseNotDelivered(run)) fail('PAUSE_NOT_DELIVERED', 'A pause request was not delivered to this computer.');
      const counts = asRecord(run['counts']);
      const agents = Array.isArray(run['agents']) ? run['agents'].length : (counts && typeof counts['agents'] === 'number' ? counts['agents'] : 0);
      const testsRunning = Array.isArray(run['tests running']) ? run['tests running'].length : (counts && typeof counts['tests running'] === 'number' ? counts['tests running'] : 0);
      const repeatingJobs = Array.isArray(run['repeating jobs']) ? run['repeating jobs'].length : (counts && typeof counts['repeating jobs'] === 'number' ? counts['repeating jobs'] : 0);
      out['agents'] = agents;
      out['testsRunning'] = testsRunning;
      out['repeatingJobs'] = repeatingJobs;
      const runSummary = str(run['summary']);
      if (runSummary !== '') out['workSummary'] = runSummary;
      break;
    }
    availability.push(out);
  }
  return { availability: availability };
}
