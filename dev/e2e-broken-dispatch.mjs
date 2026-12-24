// The runs of .github/workflows/e2e-broken.yml for one commit, started in their order (web#603).
//
// Until now a run was started by typing `gh workflow run e2e-broken.yml …`, a list a run, and whoever typed kept
// the order in mind. On PR #602 eight runs were started within half a minute, the pull request's own list not
// first, and afterwards nobody could tell from GitHub's record who had started them. This starts them instead, and
// holds four things:
//
//   1. Nothing is started until the commit's own CI is green: every run of ci.yml that has the commit as its head
//      is over and a success, and in each the job `e2e-webkit` is a success of its own (a job that was passed over
//      does not make a run red). What is lacking is said, run by run, and nothing is started.
//   2. The first list named goes alone. It is the pull request's own list, or the short batch whose times are to
//      be measured (web#550). The others are started when every sample of the first has a machine to run on.
//   3. A commit and a list have one run. When a run for this commit and this list is on its way, or is over with a
//      result for every sample, no other is started and the receipt names the one that is there. A run that was
//      cancelled, cut off or broke before every sample had its result is not taken as there: its samples are owed,
//      and the receipt says which run it was and why it does not count. A list is told by its path and its
//      content: the same path with another content is another list.
//   4. The receipt: for every list its run, who started it, how long the job that reads the list waited for a
//      machine, how long the samples waited and ran, and how long all the jobs of the run were on machines. While
//      a run is on its way the times that are not there yet are left out; `receipt` reads them again later.
//
//   node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by "<who>" [--pr <number>|none]
//        [--list-ref <ref>] [--workflow-ref <ref>] [--repo <owner/name>] [--wait <minutes>] [--receipt <file>]
//        <the first list> [<another list> …]
//   node dev/e2e-broken-dispatch.mjs receipt --sha <40 hex digits> [--list-ref <ref>] [--repo <owner/name>]
//        [--receipt <file>] <a list> [<another list> …]
//
//   --sha           the commit to break.
//   --by            who starts the runs: the bot and its thread, or the person. All of us start runs as one
//                   account, so GitHub cannot say; this is what the one who starts says of itself, and it stands in
//                   the name of the run.
//   a list          a JSON file of the repository, like dev/e2e-broken/web-548.json.
//   --list-ref      where the lists are read: a branch, a tag or a commit. Left out, the commit that is broken:
//                   a list goes with the code it fits.
//   --pr            the pull request the tables go to, or none (left out: the one whose head the commit is).
//   --workflow-ref  the branch whose copy of the workflow runs (left out: main).
//   --wait          how many minutes `send` waits for the samples of the first list to have their machines (30).
//                   When they do not in that time it ends with 3, the others not started: the same command again
//                   goes on from there, and starts nothing twice.
//   --receipt       a file the receipt is written to as well.
//
// `send` ends with 0 when every list has its run (started now, or there already), with 1 when it was refused or
// the first list's run broke, with 3 when the wait ran out. `receipt` starts nothing and only reads.
//
// It needs `node` and `gh`, signed in to an account that may start workflows; it reads no token and prints none.
// KE_GH names another `gh` to start (a wrapper, say).
//
// What it cannot hold (docs/e2e-broken.md has it at length). It holds the order of those who use it:
// `gh workflow run` typed by hand still starts a run whatever the CI says, in whatever order, and whatever runs are
// there. Such a run has to say who starts it (the workflow asks for `by`), and it is seen here by its name, so a
// list it ran is not started again. A run started from a copy of the workflow that has no run names (a branch from
// before web#603) cannot be told by its commit and list, and is not seen; nor is a list typed into a run
// (`list_json`); nor a run older than 30 days, or older than the newest 1000 of them, which is all GitHub gives to
// one search. Who started a run is what that one said: it cannot be checked. Two `send` at the same moment may
// each find no run and each start one: the receipt of the later names both. And there is no way here to start a
// list once more that has a whole run.
import { spawnSync } from "node:child_process";
import { realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cell, clock, jobName, readList } from "./e2e-broken.mjs";

/** The workflow that is started, and the one whose runs have to be green first. */
export const WORKFLOW = "e2e-broken.yml";
export const CI = "ci.yml";
/** The job of ci.yml that is looked at by its name: it runs the cases in WebKit. */
export const WEBKIT = "e2e-webkit";
/** Names of e2e-broken.yml: the job that reads the list, the step that runs a sample's cases, the job of the table and its last step. */
export const PLAN = "which samples";
export const CASES = "the cases that are to notice it";
export const TABLE = "the table";
export const TABLE_END = "every sample as the list expects";
/** How far back runs are looked for. */
export const DAYS = 30;
/** How many runs GitHub gives to one search by day at the most. */
export const MOST_FOUND = 1000;
/** What stands for the list in the name of a run whose list was typed in. */
export const TYPED = "a-list-typed-in";

const SHA = /^[0-9a-f]{40}$/;
const LIST = /^[A-Za-z0-9_][A-Za-z0-9._/-]*\.json$/;
const REF = /^[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const TITLE = /^broken ([0-9a-f]{40}) (\S+)(?: at (\S+))? by (.+)$/;

/** The name of a run, as `run-name` of the workflow makes it from what the run is given. */
export const titleOf = ({ sha, list, listRef, by }) => `broken ${sha} ${list || TYPED}${listRef ? ` at ${listRef}` : ""} by ${by}`;

/** What a run's name says of it: null when it is not such a name. `list` is null for a list typed in. */
export function readTitle(title) {
  const m = typeof title === "string" ? TITLE.exec(title) : null;
  return m ? { sha: m[1], list: m[2] === TYPED ? null : m[2], listRef: m[3] ?? "", by: m[4] } : null;
}

/** Who starts the runs, as it may stand in a run's name: null when it says nothing. */
export function whoOf(text) {
  const by = String(text ?? "").trim().replace(/ {2,}/g, " ");
  return by.length >= 2 && by.length <= 80 && !/[\u0000-\u001f\u007f]/.test(by) && /[\p{L}\p{N}]/u.test(by) ? by : null;
}

const over = (x) => x?.status === "completed";
const how = (x) => String(over(x) ? x.conclusion : x?.status).replaceAll("_", " ");
/** A job has a machine: it is not waiting for one, and GitHub names the machine. */
export const gotRunner = (job) => Boolean(job) && !["queued", "waiting", "pending", "requested"].includes(job.status) && Boolean(job.runner_name);

/**
 * Whether the commit's own CI is green. `runs` are the runs of ci.yml that have the commit as their head, `jobsOf`
 * gives a run's jobs. `lacking` says what is not there yet, run by run; `seen` what is.
 */
export function ciVerdict(runs, jobsOf) {
  const lacking = [];
  const seen = [];
  if (!runs.length) lacking.push(`no run of ${CI} has this commit as its head`);
  for (const run of runs) {
    const at = `run ${run.id} of ${CI} (${String(run.event).replaceAll("_", " ")})`;
    const jobs = jobsOf(run.id);
    const off = jobs.filter((j) => !(over(j) && (j.conclusion === "success" || j.conclusion === "skipped")));
    const webkit = jobs.find((j) => j.name === WEBKIT);
    const green = over(run) && run.conclusion === "success";
    if (!green) lacking.push(`${at} is ${over(run) ? `over, not a success: ${how(run)}` : `not over: ${how(run)}`}${off.length ? ` (${off.map((j) => `${j.name}: ${how(j)}`).join("; ")})` : ""}`);
    if (!webkit) lacking.push(`${at} has no job ${WEBKIT}`);
    else if (!(over(webkit) && webkit.conclusion === "success")) {
      if (green || !off.includes(webkit)) lacking.push(`${at}: its job ${WEBKIT} is ${how(webkit)}, not a success`);
    } else if (green) seen.push({ id: run.id, event: run.event, url: run.html_url });
  }
  return { ok: lacking.length === 0, lacking, seen };
}

/**
 * Whether a run counts as there for its list. On its way: yes. Over: only with a result for every sample (the
 * step that runs its cases ended, red or green) and with the table made. Otherwise its samples are owed.
 */
export function standingOf(run, jobs, ids) {
  if (!over(run)) return { there: true, how: "on its way" };
  const byName = new Map(jobs.map((j) => [j.name, j]));
  const ended = (job, step) => ["success", "failure"].includes(job?.steps?.find((s) => s.name === step)?.conclusion);
  const have = ids.filter((id) => ended(byName.get(jobName(id)), CASES));
  if (have.length < ids.length) return { there: false, why: `it ended ${how(run)} with a result for ${have.length} of ${ids.length} samples` };
  if (!ended(byName.get(TABLE), TABLE_END)) return { there: false, why: `it ended ${how(run)} with no table` };
  return { there: true, how: "over" };
}

const ms = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null);
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] : null);
const most = (xs) => (xs.length ? Math.max(...xs) : null);

/** The times of a run, in seconds, from GitHub's record of it and of its jobs. What is not there yet is null. */
export function timesOf(run, jobs, ids) {
  const byName = new Map(jobs.map((j) => [j.name, j]));
  // A run that was run again is read as its last attempt: GitHub gives that attempt's start and jobs.
  const from = ms(run.run_started_at) ?? ms(run.created_at);
  const secs = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
  const plan = byName.get(PLAN);
  const samples = ids.map((id) => byName.get(jobName(id))).filter(gotRunner);
  const waits = samples.map((j) => secs(from, ms(j.started_at))).filter((x) => x !== null);
  const lengths = samples.filter(over).map((j) => secs(ms(j.started_at), ms(j.completed_at))).filter((x) => x !== null);
  const done = jobs.filter((j) => gotRunner(j) && over(j));
  const ends = done.map((j) => ms(j.completed_at)).filter((x) => x !== null);
  const starts = samples.map((j) => ms(j.started_at)).filter((x) => x !== null);
  return {
    triggered: from === null ? null : new Date(from),
    planWaited: gotRunner(plan) ? secs(from, ms(plan.started_at)) : null,
    samples: ids.length,
    withRunner: samples.length,
    lastRunner: samples.length === ids.length && starts.length === ids.length ? new Date(Math.max(...starts)) : null,
    sampleWaited: { median: median(waits), longest: most(waits) },
    sampleRan: lengths.length === ids.length ? { median: median(lengths), longest: most(lengths) } : { median: null, longest: null },
    onRunners: over(run) ? done.reduce((sum, j) => sum + (secs(ms(j.started_at), ms(j.completed_at)) ?? 0), 0) : null,
    whole: over(run) && ends.length ? secs(from, Math.max(...ends)) : null,
  };
}

const span = (s) => (s === null || s === undefined ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);
const pair = (p) => (p.median === null ? "—" : `${span(p.median)}, ${span(p.longest)}`);
const link = (run) => `[${run.id}](${run.html_url})`;
const tick = (text) => `\`${String(text).replace(/[^A-Za-z0-9._/@ -]/g, "")}\``;

/**
 * The receipt, as Markdown. `rows` has one entry a list, in the order they were named:
 * { list, run, jobs, ids, sent, by, also, notWhole, untold }; `run` is null for a list with no run. `unnamed` and
 * `cut` count the runs that were not looked at, `sentAfter` has the two moments of the order.
 */
export function receipt({ sha, listCommit, by, at, ci, rows, unnamed, cut, sentAfter }) {
  const out = ["### The app broken on purpose: which runs there are", ""];
  out.push(`- The commit that is broken: ${tick(sha)}`);
  out.push(`- The lists are read at: ${tick(listCommit)}`);
  out.push(by ? `- Asked for by: ${cell(by)}, ${clock(at)}` : `- Read: ${clock(at)}; nothing was started`);
  if (ci) out.push(`- The commit's own CI: ${ci.seen.map((r) => `run [${r.id}](${r.url}) (${String(r.event).replaceAll("_", " ")}) a success, \`${WEBKIT}\` a success`).join("; ")}.`);
  out.push("- Times are Sydney's, and GitHub's own record of the runs and their jobs. What a run on its way does not have yet is left out: `receipt` reads it again.");
  out.push(`- How they are counted. **The list's job waited** (the plan's wait): from the trigger of the run to the moment its job \`${PLAN}\` had a machine. **All jobs on machines** (the runner time): for every job of the run that had a machine, from its start to its end, added up; **a sample's job took** is the same for the samples' jobs one by one. **From the trigger to a sample's machine** is the wait of the list's job, its work and the sample's own wait together.`);
  out.push("- **Started by** is what the one who started a run said of itself (`by`). Every run is started as the same account, so it cannot be checked.");
  out.push("");
  out.push("| list | run | | started by | triggered | how it stands | the list's job waited | samples | from the trigger to a sample's machine: median, longest | a sample's job took: median, longest | all jobs on machines | from the trigger to the end |");
  out.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  rows.forEach((row, n) => {
    const name = `${tick(row.list)}${n === 0 && rows.length > 1 ? " (the first)" : ""}`;
    if (!row.run) return out.push(`| ${name} | **no run** | ${row.held ? cell(row.held) : "—"} | — | — | — | — | ${row.ids.length} | — | — | — | — |`);
    const t = timesOf(row.run, row.jobs, row.ids);
    out.push(`| ${name} | ${link(row.run)} | ${row.sent ? "**started now**" : "was there"} | ${cell(row.by ?? "not said")} | ${clock(t.triggered)} | ${how(row.run)}${over(row.run) ? "" : `, ${t.withRunner} of ${t.samples} samples on a machine`}${row.run.run_attempt > 1 ? `, attempt ${row.run.run_attempt}` : ""} | ${span(t.planWaited)} | ${t.samples} | ${pair(t.sampleWaited)} | ${pair(t.sampleRan)} | ${span(t.onRunners)} | ${span(t.whole)} |`);
  });
  out.push("");
  if (sentAfter) out.push(`- The order: every sample of the first list had its machine at ${clock(sentAfter.lastRunner)}; the first of the other lists was triggered at ${clock(sentAfter.next)}.`);
  for (const row of rows) {
    for (const run of row.also ?? []) out.push(`- ${tick(row.list)} has one run more that is there: ${link(run)}.`);
    for (const x of row.notWhole ?? []) out.push(`- Not taken as there for ${tick(row.list)}: run ${link(x.run)}, ${x.why}. Its samples were owed.`);
    for (const x of row.untold ?? []) out.push(`- Not told apart for ${tick(row.list)}: run ${link(x.run)} read its list at ${tick(x.at)}, a name and not a commit: which content that was cannot be told now.`);
  }
  if (rows.some((row) => row.run?.run_attempt > 1)) out.push("- A run that was run again is read as its last attempt: the times are from the start of that attempt, and a job that was not run again brings the times of the attempt it ran in.");
  if (cut) out.push(`- GitHub gave ${cut} runs to the search, which is as many as it gives: runs older than those were not looked at.`);
  if (unnamed) out.push(`- ${unnamed} run${unnamed === 1 ? "" : "s"} of the last ${DAYS} days ${unnamed === 1 ? "has" : "have"} no name that tells the commit and the list (started before web#603, or with the list typed in): not looked at.`);
  return `${out.join("\n")}\n`;
}

/** What is asked of GitHub, through `gh`. `gh(args)` starts it and gives { status, stdout, stderr }. */
export function github(gh, repo) {
  const call = (args) => {
    const done = gh(args);
    if (done.status !== 0) {
      const said = String(done.stderr ?? "").trim().split("\n").slice(-3).join(" ");
      throw Object.assign(new Error(`gh ${args.slice(0, 2).join(" ")} did not answer: ${said || `it ended with ${done.status}`}`), { notFound: /HTTP 404/.test(said) });
    }
    return String(done.stdout ?? "");
  };
  const api = (path) => JSON.parse(call(["api", path]));
  /** Every page of a list: `key` names the list in a page. */
  const pages = (path, key) => {
    const all = [];
    for (let page = 1; page <= 50; page++) {
      const got = api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`)[key] ?? [];
      all.push(...got);
      if (got.length < 100) break;
    }
    return all;
  };
  const files = new Map();
  return {
    /** The full id of the commit a branch, a tag or a commit's id names. */
    commitOf: (ref) => api(`repos/${repo}/commits/${ref}`).sha,
    /** A file as a commit has it: { blob, text }, or null when the commit has no such file. */
    fileAt(path, commit) {
      const key = `${commit}:${path}`;
      if (!files.has(key)) {
        try {
          const f = api(`repos/${repo}/contents/${path}?ref=${commit}`);
          files.set(key, f?.type === "file" && typeof f.sha === "string" ? { blob: f.sha, text: Buffer.from(String(f.content ?? ""), "base64").toString("utf8") } : null);
        } catch (e) {
          if (!e.notFound) throw e;
          files.set(key, null);
        }
      }
      return files.get(key);
    },
    ciRuns: (sha) => pages(`repos/${repo}/actions/workflows/${CI}/runs?head_sha=${sha}`, "workflow_runs"),
    /** The runs of the workflow since a day, the newest first. */
    brokenRuns: (since) => pages(`repos/${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&created=${encodeURIComponent(`>=${since}`)}`, "workflow_runs"),
    run: (id) => api(`repos/${repo}/actions/runs/${id}`),
    jobs: (id) => pages(`repos/${repo}/actions/runs/${id}/jobs`, "jobs"),
    /** Starts a run. What it is given goes to `gh` as arguments, never through a shell. */
    start({ workflowRef, sha, list, listRef, pr, by }) {
      call(["workflow", "run", WORKFLOW, "--repo", repo, "--ref", workflowRef, "-f", `sha=${sha}`, "-f", `list=${list}`, "-f", `list_ref=${listRef}`, ...(pr ? ["-f", `pr=${pr}`] : []), "-f", `by=${by}`]);
    },
  };
}

const day = (date) => date.toISOString().slice(0, 10);

/** The lists as the commit has them, and the runs that are there for them. Starts nothing. */
function look(hub, { sha, lists, listCommit, now }) {
  const faults = [];
  const rows = lists.map((list) => {
    const file = hub.fileAt(list, listCommit);
    if (!file) return faults.push(`${list} is not a file of ${listCommit}`), null;
    try {
      return { list, blob: file.blob, ids: readList(file.text).samples.map((s) => s.id) };
    } catch (e) {
      return faults.push(`${list}: ${e.message.split("\n")[0]}`), null;
    }
  });
  if (faults.length) return { faults };
  const runs = hub.brokenRuns(day(new Date(now - DAYS * 86400e3)));
  const told = runs.map((run) => ({ run, title: readTitle(run.display_title) }));
  const unnamed = told.filter((x) => !x.title || !x.title.list).length;
  for (const row of rows) {
    Object.assign(row, { run: null, jobs: [], sent: false, by: null, also: [], notWhole: [], untold: [] });
    // The oldest first: the run that was there first is the one a later one is told of.
    for (const { run, title } of told.filter((x) => x.title && x.title.sha === sha && x.title.list === row.list).reverse()) {
      const at = title.listRef ? (SHA.test(title.listRef) ? title.listRef : null) : run.head_sha;
      if (!at) {
        row.untold.push({ run, at: title.listRef });
        continue;
      }
      if (hub.fileAt(row.list, at)?.blob !== row.blob) continue;
      const jobs = hub.jobs(run.id);
      const standing = standingOf(run, jobs, row.ids);
      if (!standing.there) row.notWhole.push({ run, why: standing.why });
      else if (row.run) row.also.push(run);
      else Object.assign(row, { run, jobs, by: title.by });
    }
  }
  return { rows, unnamed, cut: runs.length >= MOST_FOUND ? runs.length : 0, known: new Set(runs.map((r) => r.id)) };
}

/**
 * `send`: see the head of the file. `deps` are { gh, now, sleep, say }: `now()` in milliseconds, `sleep(ms)`
 * waits, `say(line)` tells how far it is. Gives { code, text }: the receipt, or why nothing was started.
 */
export async function send(asked, deps) {
  const { sha, lists, pr = "", workflowRef = "main", wait = 30 } = asked;
  const by = whoOf(asked.by);
  const faults = [];
  if (!SHA.test(sha ?? "")) faults.push("--sha is to be the full id of a commit: 40 hex digits, small letters");
  if (!by) faults.push('--by is to say who starts the runs, as "Ke 复核" or "KE coder, thread fab114ad"');
  if (!lists?.length) faults.push("name a list: a JSON file of the repository, the pull request's own first");
  for (const l of lists ?? []) if (!LIST.test(l) || l.includes("..")) faults.push(`${l} is not a .json file of the repository, from its top`);
  if (new Set(lists).size !== (lists ?? []).length) faults.push("a list is named twice");
  if (pr && pr !== "none" && !/^[1-9][0-9]{0,6}$/.test(pr)) faults.push("--pr is to be the number of a pull request, or none");
  if (!REF.test(workflowRef)) faults.push("--workflow-ref is to be a branch");
  if (asked.listRef && !REF.test(asked.listRef)) faults.push("--list-ref is to be a branch, a tag or a commit");
  if (!REPO.test(asked.repo ?? "")) faults.push("--repo is to be owner/name");
  if (faults.length) return { code: 1, text: `REFUSED: nothing was started.\n${faults.map((f) => `- ${f}`).join("\n")}\n` };

  const hub = github(deps.gh, asked.repo);
  const listCommit = SHA.test(asked.listRef ?? "") ? asked.listRef : hub.commitOf(asked.listRef || sha);
  const looked = () => look(hub, { sha, lists, listCommit, now: deps.now() });
  let state = looked();
  if (state.faults) return { code: 1, text: `REFUSED: nothing was started.\n${state.faults.map((f) => `- ${f}`).join("\n")}\n` };

  // 1. The commit's own CI. Asked again before a list is started later: a run of it may have been started anew.
  const ciNow = () => ciVerdict(hub.ciRuns(sha), hub.jobs);
  const ci = ciNow();
  const refused = () => ({ code: 1, text: `REFUSED: the commit's own CI is not green, so nothing was started for ${sha}.\n${ci.lacking.map((l) => `- ${l}`).join("\n")}\nWhat is there for the lists already: the same words after \`receipt\`.\n` });
  if (!ci.ok) return refused();

  const at = new Date(deps.now());
  const text = (more = {}) => receipt({ sha, listCommit, by, at, ci, rows: state.rows, unnamed: state.unnamed, cut: state.cut, sentAfter: null, ...more });
  /** Starts the run of a list and finds it among the runs: by its name, and as one that was not there before. */
  const start = async (row) => {
    const title = titleOf({ sha, list: row.list, listRef: listCommit, by });
    const since = day(new Date(deps.now() - 86400e3));
    hub.start({ workflowRef, sha, list: row.list, listRef: listCommit, pr, by });
    deps.say(`started: ${row.list}`);
    for (let tries = 0; tries < 30; tries++) {
      await deps.sleep(3000);
      const run = hub.brokenRuns(since).find((r) => !state.known.has(r.id) && r.display_title === title);
      if (run) {
        state.known.add(run.id);
        return Object.assign(row, { run, jobs: hub.jobs(run.id), sent: true, by });
      }
    }
    throw new Error(`${row.list} was started, but its run is not among the runs of ${WORKFLOW} after 90 s: look at the list of runs before anything is started again`);
  };

  const [first, ...others] = state.rows;
  // 2 and 3. The first list alone, when no run of it is there.
  if (!first.run) await start(first);
  let sentAfter = null;
  if (others.some((row) => !row.run)) {
    // Every sample of the first has to have its machine before another list is started.
    const until = deps.now() + wait * 60e3;
    for (;;) {
      first.run = hub.run(first.run.id);
      first.jobs = hub.jobs(first.run.id);
      const t = timesOf(first.run, first.jobs, first.ids);
      const plan = first.jobs.find((j) => j.name === PLAN);
      if (t.lastRunner) {
        sentAfter = { lastRunner: t.lastRunner };
        break;
      }
      const held = over(plan) && plan.conclusion !== "success" ? `the job that reads the first list ended ${how(plan)}` : over(first.run) ? `the run of the first list ended ${how(first.run)} with ${t.withRunner} of ${t.samples} samples on a machine` : null;
      if (held) {
        for (const row of others) if (!row.run) row.held = "not started";
        return { code: 1, text: `${text()}\nSTOPPED: ${held} (run ${first.run.id}), so the other lists were not started.\n` };
      }
      if (deps.now() >= until) {
        for (const row of others) if (!row.run) row.held = "not started yet";
        return { code: 3, text: `${text()}\nNOT YET: after ${wait} min ${t.withRunner} of ${t.samples} samples of the first list have a machine (run ${first.run.id}). The other lists were not started; the same command again goes on from here.\n` };
      }
      deps.say(`waiting: ${t.withRunner} of ${t.samples} samples of ${first.list} have a machine`);
      await deps.sleep(15000);
    }
    // Looked at again: somebody else may have started one of them in the meantime, or the CI may have been run anew.
    const later = ciNow();
    if (!later.ok) {
      for (const row of others) if (!row.run) row.held = "not started";
      return { code: 1, text: `${text()}\nSTOPPED: the commit's own CI is not green any more, so the other lists were not started.\n${later.lacking.map((l) => `- ${l}`).join("\n")}\n` };
    }
    const again = looked();
    for (const row of others) {
      const now = again.rows.find((x) => x.list === row.list);
      if (!row.run && now.run) Object.assign(row, now);
    }
    for (const id of again.known) state.known.add(id);
    for (const row of others) {
      if (row.run) continue;
      await start(row);
      sentAfter.next ??= new Date(ms(row.run.created_at));
    }
    if (!sentAfter.next) sentAfter = null;
  }
  // Looked at once more: a run somebody else started in the same moment is named in the receipt, not passed over.
  const last = looked();
  for (const row of state.rows) {
    const now = last.rows.find((x) => x.list === row.list);
    Object.assign(row, { also: [now.run, ...now.also].filter((r) => r && r.id !== row.run.id), notWhole: now.notWhole, untold: now.untold });
  }
  return { code: 0, text: text({ sentAfter }) };
}

/** `receipt`: what is there for the lists, read only. */
export function read(asked, deps) {
  const { sha, lists } = asked;
  const faults = [];
  if (!SHA.test(sha ?? "")) faults.push("--sha is to be the full id of a commit: 40 hex digits, small letters");
  if (!lists?.length) faults.push("name a list: a JSON file of the repository");
  for (const l of lists ?? []) if (!LIST.test(l) || l.includes("..")) faults.push(`${l} is not a .json file of the repository, from its top`);
  if (asked.listRef && !REF.test(asked.listRef)) faults.push("--list-ref is to be a branch, a tag or a commit");
  if (!REPO.test(asked.repo ?? "")) faults.push("--repo is to be owner/name");
  if (faults.length) return { code: 1, text: `${faults.map((f) => `- ${f}`).join("\n")}\n` };
  const hub = github(deps.gh, asked.repo);
  const listCommit = SHA.test(asked.listRef ?? "") ? asked.listRef : hub.commitOf(asked.listRef || sha);
  const state = look(hub, { sha, lists, listCommit, now: deps.now() });
  if (state.faults) return { code: 1, text: `${state.faults.map((f) => `- ${f}`).join("\n")}\n` };
  return { code: state.rows.every((row) => row.run) ? 0 : 1, text: receipt({ sha, listCommit, by: null, at: new Date(deps.now()), ci: null, rows: state.rows, unnamed: state.unnamed, cut: state.cut, sentAfter: null }) };
}

/** What was typed after the verb: the words with `--`, and the lists. */
export function argsOf(argv) {
  const WORDS = { "--sha": "sha", "--by": "by", "--pr": "pr", "--list-ref": "listRef", "--workflow-ref": "workflowRef", "--repo": "repo", "--wait": "wait", "--receipt": "receipt" };
  const asked = { lists: [] };
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    if (!word.startsWith("--")) asked.lists.push(word);
    else if (!(word in WORDS) || i + 1 >= argv.length) throw new Error(`${word} is not a word of this command, or has nothing after it`);
    else asked[WORDS[word]] = argv[++i];
  }
  if (asked.wait !== undefined) {
    if (!/^[1-9][0-9]{0,2}$/.test(asked.wait)) throw new Error("--wait is to be a number of minutes");
    asked.wait = Number(asked.wait);
  }
  return asked;
}

function isTheCommand() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isTheCommand()) {
  const [verb, ...rest] = process.argv.slice(2);
  const gh = (args) => spawnSync(process.env.KE_GH || "gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const deps = { gh, now: () => Date.now(), sleep: (t) => new Promise((done) => setTimeout(done, t)), say: (line) => console.error(line) };
  try {
    if (verb !== "send" && verb !== "receipt") throw new Error("usage: node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by <who> [--pr <number>|none] [--list-ref <ref>] [--workflow-ref <ref>] [--repo <owner/name>] [--wait <minutes>] [--receipt <file>] <the first list> [<another list> …] | receipt --sha <40 hex digits> [--list-ref <ref>] [--repo <owner/name>] [--receipt <file>] <a list> [<another list> …]");
    const asked = argsOf(rest);
    if (!asked.repo) {
      const here = gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
      asked.repo = here.status === 0 ? String(here.stdout).trim() : "";
    }
    const { code, text } = verb === "send" ? await send(asked, deps) : read(asked, deps);
    process.stdout.write(text);
    if (asked.receipt) writeFileSync(asked.receipt, text);
    process.exit(code);
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(1);
  }
}
