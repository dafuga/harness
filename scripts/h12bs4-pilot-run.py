"""Bind the timed pilot and its integration to one immutable run descriptor."""

import collections
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path.cwd().resolve()


def read(path):
    return json.loads(path.read_text())


def save(path, value):
    with path.open("x") as stream:
        json.dump(value, stream, indent=2)
        stream.write("\n")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def head():
    return git("rev-parse", "HEAD").decode().strip()


def run_path(folder):
    return folder / "pipeline"


def plan_run(folder, prior, selection, timing):
    before = read(prior / "run.json")
    previous_feature = read(prior / "feature.json")
    roster = read(selection)
    durations = read(timing)
    units = before["units"]
    if len(units) != 100 or len(set(units)) != 100 or set(units) != set(roster) or set(units) != set(durations):
        raise ValueError("The rerun must use exactly the 100 baseline quality units.")
    baseline_verification = {unit: [roster[unit]["test"]] for unit in units}
    paths = {path for entry in roster.values() for path in [entry["test"], *entry["source"]]}
    git("--literal-pathspecs", "diff", "--exit-code", before["sourceCommit"], "HEAD", "--", *sorted(paths))
    verification = {}
    rules = read(ROOT / "scripts/h12bs4-pilot-test-map.json")
    for unit in units:
        entry = roster[unit]
        extra = rules[entry["test"]]["generated"]
        git("cat-file", "-e", "HEAD:" + extra)
        entry["generated"] = extra
        verification[unit] = [entry["test"], extra]
    if before["verificationFiles"] not in (baseline_verification, verification):
        raise ValueError("The rerun must preserve the exact baseline verification paths.")
    folder.mkdir(mode=0o700)
    save(folder / "verification.json", verification)
    save(folder / "verification-timing.json", durations)
    save(folder / "binding.json", {
        "checkout": str(ROOT), "item": before["item"], "sourceCommit": head(),
        "feature": previous_feature["id"] + "-sonnet-fallback", "goal": previous_feature["goal"],
        "units": units, "verification": verification, "roster": roster,
    })


def bound_run(folder, expected_head=None):
    binding = read(folder / "binding.json")
    if binding["checkout"] != str(ROOT) or (expected_head or binding["sourceCommit"]) != head():
        raise ValueError("Pilot checkout or source revision differs from its run binding.")
    artifact = read(run_path(folder) / "run.json")
    feature = read(run_path(folder) / "feature.json")
    if (
        artifact != {
            "item": binding["item"], "sourceCommit": binding["sourceCommit"],
            "fromScratch": True, "verificationFiles": binding["verification"], "units": binding["units"],
        }
        or feature["id"] != binding["feature"] or feature["goal"] != binding["goal"]
    ):
        raise ValueError("Pipeline receipts do not describe this bound cohort.")
    return binding


def queue_results(binding):
    queue = json.loads(git("show", "refs/harness/tasks:queue.json"))
    matches = [task for task in queue["tasks"] if task["feature"]["id"] == binding["feature"]]
    indexed = {}
    for task in sorted(matches, key=lambda value: (value["id"].endswith(".sonnet"), value["id"].endswith(".contract-fix"))):
        unit = task["module"]["id"]
        if unit not in binding["roster"] or task["sourceCommit"] != binding["sourceCommit"]:
            raise ValueError("Task receipt has the wrong source or cohort.")
        if (task.get("result") or {}).get("sourceCommit", task["sourceCommit"]) != binding["sourceCommit"]:
            raise ValueError("Task result does not match its pinned source.")
        prior = indexed.get(unit)
        if prior and (prior["status"] != "failed" or task["id"] not in {prior["id"] + suffix for suffix in (".contract-fix", ".sonnet", ".contract-fix.sonnet")}):
            raise ValueError("Unexpected duplicate task for a bound unit.")
        indexed[unit] = task
    return indexed


def candidate_patches(binding, tasks):
    patches, touched = [], set()
    for unit, task in tasks.items():
        if task["status"] != "review":
            continue
        result = task["result"]
        expected = binding["roster"][unit]
        paths = set(result["changedFiles"])
        allowed = {*binding["verification"][unit], *expected["source"]}
        if not paths <= allowed or touched & paths:
            raise ValueError("Checkpoint changes leave their disjoint scope.")
        if paths:
            patches.append(git("--literal-pathspecs", "diff", "--binary", binding["sourceCommit"], result["checkpointCommit"], "--", *sorted(paths)))
            touched.update(paths)
    return b"".join(patches), sorted(touched)


def combined_tests(folder, binding, passed_native):
    groups = collections.defaultdict(list)
    for unit in binding["units"]:
        entry = binding["roster"][unit]
        if entry["test"] not in groups[entry["workspace"]]:
            groups[entry["workspace"]].append(entry["test"])
        if unit in passed_native:
            groups[entry["workspace"]].append(entry["generated"])
    suites, status = [], 0
    for workspace, tests in groups.items():
        workspace_root = ROOT / workspace
        report = folder / ("combined-" + workspace.replace("/", "-").replace(".", "root") + ".json")
        filters = [str((ROOT / test).relative_to(workspace_root)) for test in tests]
        command = ["node", str(ROOT / "node_modules/vitest/vitest.mjs"), "run", *filters,
                   "--maxWorkers", "8", "--reporter=json", "--outputFile", str(report)]
        result = subprocess.run(command, cwd=workspace_root, timeout=240, check=False)
        status = max(status, result.returncode)
        if report.exists():
            suites.extend(read(report)["testResults"])
    save(folder / "combined-check.json", {"testResults": suites, "exitCode": status})
    return suites, status


def integrate(folder):
    binding = bound_run(folder)
    if git("status", "--porcelain", "--untracked-files=all").strip():
        raise ValueError("Pilot checkout must be clean before integration.")
    if (folder / "final.json").exists():
        raise ValueError("This pilot already has a final result.")
    tasks = queue_results(binding)
    if not tasks or any(task["status"] in {"running", "queued"} for task in tasks.values()):
        raise ValueError("Await the run's admitted builds before integration.")
    patch, paths = candidate_patches(binding, tasks)
    if patch:
        subprocess.run(["git", "apply", "--index", "--whitespace=nowarn"], input=patch, check=True)
        git("-c", "user.name=Harness Pilot", "-c", "user.email=harness-pilot@users.noreply.github.com",
            "commit", "-m", "chore: integrate the bound Sonnet fallback checkpoints")
    started = time.time()
    reviews = [unit for unit, task in tasks.items() if task["status"] == "review"]
    suites, status = combined_tests(folder, binding, set(reviews))
    ended = time.time()
    passing = {str(Path(suite["name"]).relative_to(ROOT)) for suite in suites if suite["status"] == "passed"}
    save(folder / "final.json", {
        "reachedReview": len(reviews), "passing": sum(set(binding["verification"][unit]) <= passing for unit in reviews),
        "checkExitCode": status, "verificationSeconds": ended - started,
        "endToEndSeconds": ended - float((folder / "start").read_text()),
        "exactPilotCommit": head(), "changedFiles": paths,
        "taskStatuses": dict(collections.Counter(task["status"] for task in tasks.values())),
    })


def pipeline(folder):
    binding = read(folder / "binding.json")
    if binding["checkout"] != str(ROOT) or binding["sourceCommit"] != head() or git("status", "--porcelain").strip():
        raise ValueError("Pilot pipeline must start from its clean pinned checkout.")
    env = dict(os.environ, HARNESS_RUN_D_EVIDENCE="1", HARNESS_RESOURCE_PRIORITY="agent-test", HARNESS_TASK_CPUS="0.025",
               HARNESS_TASK_MEMORY_MIB="512", GIT_AUTHOR_NAME="Harness Pilot",
               GIT_AUTHOR_EMAIL="harness-pilot@users.noreply.github.com",
               GIT_COMMITTER_NAME="Harness Pilot", GIT_COMMITTER_EMAIL="harness-pilot@users.noreply.github.com")
    command = ["timeout", "-k", "15s", "30m", "bun", "scripts/contract-pipeline.ts",
               "--item", binding["item"], "--feature", binding["feature"], "--goal", binding["goal"],
               "--budget-usd", "420", "--parallel", "18", "--writer-effort", "low", "--from-scratch",
               "--verification-map", str(folder / "verification.json"),
               "--verification-timing", str(folder / "verification-timing.json"),
               "--out", str(run_path(folder)), "--build-workers", "10", *binding["units"]]
    with (folder / "start").open("x") as marker:
        marker.write(str(time.time()))
    with (folder / "pipeline.log").open("x") as log:
        result = subprocess.run(command, env=env, stdout=log, stderr=subprocess.STDOUT, check=False)
    save(folder / "pipeline-exit.json", {"code": result.returncode})
    return result.returncode


def audit(folder, retry):
    final = read(folder / "final.json")
    bound_run(folder, final["exactPilotCommit"])
    if final["endToEndSeconds"] <= 0:
        raise ValueError("Finish and time the exact combined check before starting Opus.")
    command = ["timeout", "-k", "15s", "15m", "bun", "scripts/contract-pipeline/reviewBenchmark.ts",
               str(run_path(folder)), str(folder / "final.json")]
    if retry:
        command.append("--retry-failed")
    env = dict(os.environ, HARNESS_RESOURCE_PRIORITY="agent-test", HARNESS_TASK_CPUS="0.1",
               HARNESS_TASK_MEMORY_MIB="768")
    with (folder / ("opus-retry.log" if retry else "opus.log")).open("a") as log:
        return subprocess.run(command, env=env, stdout=log, stderr=subprocess.STDOUT, check=False).returncode


def main():
    mode, directory, *args = sys.argv[1:]
    folder = Path(directory).resolve()
    if mode == "prepare" and len(args) == 3:
        plan_run(folder, *(Path(value).resolve() for value in args))
    elif mode == "validate":
        bound_run(folder)
    elif mode == "pipeline":
        return pipeline(folder)
    elif mode == "integrate":
        integrate(folder)
    elif mode in {"audit", "audit-retry"}:
        return audit(folder, mode == "audit-retry")
    else:
        raise ValueError("Expected prepare, validate, pipeline, integrate or audit.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
