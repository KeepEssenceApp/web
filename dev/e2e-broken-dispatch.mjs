// The runs of .github/workflows/e2e-broken.yml for one commit, started in their order (web#603, web#626).
//
// Until now a run was started by typing `gh workflow run e2e-broken.yml …`, a list a run, and whoever typed kept
// the order in mind. On PR #602 eight runs were started within half a minute, the pull request's own list not
// first, and afterwards nobody could tell from GitHub's record who had started them. This starts them instead, and
// holds four things:
//
//   1. Nothing is started until the commit's own CI is green: every run of ci.yml that has the commit as its head
//      is over and a success, and in each the job `e2e-webkit` is a success of its own (a job that was passed over
//      does not make a run red). What is lacking is said, run by run, and nothing is started.
//   2. The short batch goes first, alone: the samples that the lists of dev/e2e-broken/ mark with
//      "boundary": true, the ones that move the ten seconds a change is given (K1 among them), whose times are to
//      be measured with nothing else in the queue (web#550, web#626). Which samples those are is said in the
//      lists, on the samples, and nowhere else. Nobody names the batch: for every commit whose lists mark a
//      sample, the marked samples are put together as one list and started in a run of their own, once, that
//      list typed into the run (`list_json`). When every sample of it has a machine to run on, the first list
//      named is started, alone as well: the pull request's own. The others are started when every sample of that
//      one has a machine. The short samples of a list run in one job, one after another (web#722): such a job's
//      machine is the machine of every sample of it, so a list of short samples has its machines when that job
//      has one. A commit whose lists mark no sample (a branch from before web#626) has no short batch:
//      its lists go as they did, the first named alone and then the others, the receipt says so, and no sample
//      is left out for it. A marked sample runs with its own list as well, as every sample of that list does.
//   3. A commit and a list have one run. When a run for this commit and this list is on its way, or is over with a
//      result for every sample, no other is started and the receipt names the one that is there. A run that was
//      cancelled, cut off or broke before every sample had its result is not taken as there: its samples are owed,
//      and the receipt says which run it was and why it does not count. A list is told by its path and its
//      content: the same path with another content is another list. The short batch has no path: its run is
//      given the commit the marks were read at, which then stands in the run's name, and it is told by that
//      commit's marked samples, read again, being the same as these, and by its jobs being those samples'. Whether
//      every sample has its result is read from the run itself: from the step of its table that is red when one
//      has none (`RESULTS`), and for a run of a copy of the workflow from before web#722, which has a job for
//      every sample and no such step, from each sample's job.
//   4. The receipt: for every list its run, who started it, how long the job that reads the list waited for a
//      machine, how long the samples waited and ran, and how long all the jobs of the run were on machines; and
//      the three parts of a run apart, the list's job, the samples' jobs and the table's job, each with how long
//      it was queued and how long it ran. While a run is on its way the times that are not there yet are left
//      out; `receipt` reads them again later.
//
//   node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by "<who>" [--pr <number>|none]
//        [--list-ref <ref>] [--workflow-ref <ref>] [--repo <owner/name>] [--wait <minutes>] [--receipt <file>]
//        <the first list> [<another list> …]
//   node dev/e2e-broken-dispatch.mjs receipt --sha <40 hex digits> [--list-ref <ref>] [--repo <owner/name>]
//        [--receipt <file>] <a list> [<another list> …]
//
//   node dev/e2e-broken-dispatch.mjs waits [--repo <owner/name>] [--receipt <file>] <the number of a run> [<another> …]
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
//   --wait          how many minutes `send` waits for the samples of the short batch, and then for those of the
//                   first list, to have their machines (30 each). When they do not in that time it ends with 3,
//                   the lists after not started: the same command again goes on from there, and starts nothing
//                   twice.
//   --receipt       a file the receipt is written to as well.
//
// How long each run waited for its first job (web#818). The receipt of `send` and of `receipt` ends with it, for
// the runs of the commit's own CI and for the lists' runs; `waits` gives it for any runs, named by their numbers
// (a CI started by hand has no other receipt). Two stretches, from GitHub's record: from the run being made to the
// first of its jobs being made, and from that job being made to its machine. A run that had no job for more than
// two minutes has a line of its own, with the jobs of this repository that were on machines in that stretch and
// the labels of their runners. It only reads: it starts nothing, and holds nothing back.
//
// Before anything is started, and before the CI is asked after, the lists that are about to be started are held
// against the commit that is to be broken, as GitHub has it (web#859, `unfit`): every text to find is in its file
// exactly once, every file of cases is there. One that does not fit is refused here, with its list, its sample,
// which edit and how many times; nothing is started. The run's own first job looks again.
//
// `send` ends with 0 when every list has its run (started now, or there already), with 1 when it was refused or
// the run of the short batch or of the first list broke, with 3 when the wait ran out. `receipt` starts nothing
// and only reads.
//
// It needs `node` and `gh`, signed in to an account that may start workflows; it reads no token and prints none.
// KE_GH names another `gh` to start (a wrapper, say).
//
// What it cannot hold (docs/e2e-broken.md has it at length). It holds the order of those who use it:
// `gh workflow run` typed by hand still starts a run whatever the CI says, in whatever order, and whatever runs are
// there. Such a run has to say who starts it (the workflow asks for `by`), and it is seen here by its name, so a
// list it ran is not started again. A run started from a copy of the workflow that has no run names (a branch from
// before web#603) cannot be told by its commit and list, and is not seen; nor is a list typed into a run by hand
// (`list_json`: the one typed list that is seen is the short batch, started from here); nor a run older than 30
// days, or older than the newest 1000 of them, which is all GitHub gives to one search. Who started a run is what
// that one said: it cannot be checked. Two `send` at the same moment may each find no run and each start one: the
// receipt of the later names both. And there is no way here to start a list once more that has a whole run, nor
// one to leave the short batch out. A list with a marked sample is read only by a copy of the workflow's tool
// that knows the mark: a run started with `--workflow-ref` at a branch from before web#626 stops at such a list.
// And a copy of this file from before web#722 does not know a job of several samples: it finds no sample of such
// a run on a machine, starts the list once more and stops there, saying so. Runs are started and read with the
// copy of this file that `main` has. A job of several samples says in its name only its first sample and how many
// more: a list typed in by hand beside the commit that begins with the same sample and has as many is taken for
// the short batch.
import { spawnSync } from "node:child_process";
import { realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MOST, cell, clock, faultsAgainst, jobName, readList } from "./e2e-broken.mjs";

/** The workflow that is started, and the one whose runs have to be green first. */
export const WORKFLOW = "e2e-broken.yml";
export const CI = "ci.yml";
/** The job of ci.yml that is looked at by its name: it runs the cases in WebKit. */
export const WEBKIT = "e2e-webkit";
/**
 * Names of e2e-broken.yml: the job that reads the list, the step that runs the cases of a job's samples, the job of
 * the table, its step that is red when a sample left no result, and its last step.
 */
export const PLAN = "which samples";
export const CASES = "the cases that are to notice it";
export const TABLE = "the table";
export const RESULTS = "every sample has a result";
export const TABLE_END = "every sample as the list expects";
/** The name of a job of several samples, as `groupName` of dev/e2e-broken.mjs makes it: which of how many, its first sample, how many more. */
const GROUP = /^broken: ([1-9][0-9]*) of ([1-9][0-9]*), (\S+) and ([1-9][0-9]*) more$/;
/** How far back runs are looked for. */
export const DAYS = 30;
/** How many runs GitHub gives to one search by day at the most. */
export const MOST_FOUND = 1000;
/** Where the lists are whose samples may be marked for the short batch, and the word that marks one. */
export const LISTS = "dev/e2e-broken";
export const MARK = "boundary";
/** How the short batch is called where a list is named: it has no file. */
export const SHORT = "the short batch";
/** How many characters of a list are typed into a run at the most: all that a run is given holds 65,535. */
export const MOST_TYPED = 60000;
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
 * The jobs of a run that run its samples, from their names: [{ job, samples, first }], with how many samples a job
 * has and the first of them. `grouped` says that one of them has several (web#722), and `expected` how many such
 * jobs the run has in all: a job of several says it in its name, and a run with none has a job for every sample.
 * Before the list is read a run has no such job, and is taken as one that will have a job for every sample.
 */
export function sampleJobsOf(jobs, ids) {
  const told = jobs.filter((j) => typeof j?.name === "string" && j.name.startsWith(jobName(""))).map((job) => ({ job, group: GROUP.exec(job.name) }));
  const several = told.find((x) => x.group);
  if (!several) {
    const byName = new Map(jobs.map((j) => [j.name, j]));
    return { grouped: false, expected: ids.length, jobs: ids.filter((id) => byName.has(jobName(id))).map((id) => ({ job: byName.get(jobName(id)), samples: 1, first: id })) };
  }
  return { grouped: true, expected: Number(several.group[2]), jobs: told.map(({ job, group }) => (group ? { job, samples: Number(group[4]) + 1, first: group[3] } : { job, samples: 1, first: job.name.slice(jobName("").length) })) };
}

/**
 * Whether the jobs of a run are those of these samples and of no others, as far as their names say: every job's
 * first sample is one of them, and the jobs have no more samples than there are (as many, when all the jobs are
 * there).
 */
export function jobsAreOf(jobs, ids) {
  const mine = jobs.filter((j) => typeof j?.name === "string" && j.name.startsWith(jobName("")));
  const { expected, jobs: told } = sampleJobsOf(jobs, ids);
  const count = told.reduce((sum, x) => sum + x.samples, 0);
  return told.length === mine.length && told.every((x) => ids.includes(x.first)) && new Set(told.map((x) => x.first)).size === told.length && (told.length === expected ? count === ids.length : count < ids.length);
}

/**
 * Whether a run counts as there for its list. On its way: yes. Over: only with a result for every sample and with
 * the table made. Otherwise its samples are owed. Whether every sample has its result is what the table's job
 * says in its step `RESULTS`, red when one has none: in a job of several samples the jobs' own steps do not tell
 * one sample from the next. A run of a copy of the workflow from before web#722 has no such step and a job for
 * every sample: there a sample has its result when the step that runs its cases ended, red or green.
 */
export function standingOf(run, jobs, ids) {
  if (!over(run)) return { there: true, how: "on its way" };
  const byName = new Map(jobs.map((j) => [j.name, j]));
  const stepOf = (job, step) => job?.steps?.find((s) => s.name === step);
  const ended = (job, step) => ["success", "failure"].includes(stepOf(job, step)?.conclusion);
  const results = stepOf(byName.get(TABLE), RESULTS);
  if (results) {
    if (results.conclusion === "failure") return { there: false, why: `it ended ${how(run)} with a sample that has no result (its table says which)` };
    if (results.conclusion !== "success") return { there: false, why: `it ended ${how(run)} with no table` };
  } else {
    if (sampleJobsOf(jobs, ids).grouped) return { there: false, why: `it ended ${how(run)} with no table` };
    const have = ids.filter((id) => ended(byName.get(jobName(id)), CASES));
    if (have.length < ids.length) return { there: false, why: `it ended ${how(run)} with a result for ${have.length} of ${ids.length} samples` };
  }
  if (!ended(byName.get(TABLE), TABLE_END)) return { there: false, why: `it ended ${how(run)} with no table` };
  return { there: true, how: "over" };
}

const ms = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null);
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] : null);
const most = (xs) => (xs.length ? Math.max(...xs) : null);

/**
 * The times of a run, in seconds, from GitHub's record of it and of its jobs. What is not there yet is null.
 * A sample has a machine when the job it runs in has one: `withRunner` counts samples, the waits and the lengths
 * are of the samples' jobs, once for each job.
 */
export function timesOf(run, jobs, ids) {
  const byName = new Map(jobs.map((j) => [j.name, j]));
  // A run that was run again is read as its last attempt: GitHub gives that attempt's start and jobs.
  const from = ms(run.run_started_at) ?? ms(run.created_at);
  const secs = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
  const plan = byName.get(PLAN);
  const { grouped, expected, jobs: told } = sampleJobsOf(jobs, ids);
  const onMachines = told.filter((x) => gotRunner(x.job));
  const samples = onMachines.map((x) => x.job);
  const waits = samples.map((j) => secs(from, ms(j.started_at))).filter((x) => x !== null);
  const lengths = samples.filter(over).map((j) => secs(ms(j.started_at), ms(j.completed_at))).filter((x) => x !== null);
  const done = jobs.filter((j) => gotRunner(j) && over(j));
  const ends = done.map((j) => ms(j.completed_at)).filter((x) => x !== null);
  const starts = samples.map((j) => ms(j.started_at)).filter((x) => x !== null);
  return {
    triggered: from === null ? null : new Date(from),
    planWaited: gotRunner(plan) ? secs(from, ms(plan.started_at)) : null,
    samples: ids.length,
    grouped,
    sampleJobs: expected,
    withRunner: onMachines.reduce((sum, x) => sum + x.samples, 0),
    lastRunner: samples.length === expected && starts.length === expected ? new Date(Math.max(...starts)) : null,
    sampleWaited: { median: median(waits), longest: most(waits) },
    sampleRan: lengths.length === expected ? { median: median(lengths), longest: most(lengths) } : { median: null, longest: null },
    onRunners: over(run) ? done.reduce((sum, j) => sum + (secs(ms(j.started_at), ms(j.completed_at)) ?? 0), 0) : null,
    whole: over(run) && ends.length ? secs(from, Math.max(...ends)) : null,
  };
}

/**
 * The three parts of a run apart, in seconds: the job that reads the list, the samples' jobs, the job of the table,
 * each with how long it was queued and how long it ran. The list's job is queued from the trigger of the run; a
 * sample's job and the table's from the moment GitHub made the job, which is when the list was read and when the
 * last sample ended. What is not there yet is null.
 */
export function partsOf(run, jobs, ids) {
  const byName = new Map(jobs.map((j) => [j.name, j]));
  const secs = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
  const queued = (j, since) => (gotRunner(j) ? secs(since ?? ms(j.created_at), ms(j.started_at)) : null);
  const ran = (j) => (gotRunner(j) && over(j) ? secs(ms(j.started_at), ms(j.completed_at)) : null);
  const of = (xs) => ({ median: median(xs), longest: most(xs) });
  const { expected, jobs: told } = sampleJobsOf(jobs, ids);
  const samples = told.map((x) => x.job);
  const waits = samples.map((j) => queued(j)).filter((x) => x !== null);
  const lengths = samples.map(ran).filter((x) => x !== null);
  return {
    list: { queued: queued(byName.get(PLAN), ms(run.run_started_at) ?? ms(run.created_at)), ran: ran(byName.get(PLAN)) },
    samples: { queued: of(waits), ran: lengths.length === expected ? of(lengths) : of([]) },
    table: { queued: queued(byName.get(TABLE)), ran: ran(byName.get(TABLE)) },
  };
}

/** A run that has no job this many seconds after it was made is told apart (web#818). */
export const LATE = 120;

/**
 * How long a run waited for its first job, in seconds, from GitHub's record of the run and of its jobs (web#818):
 * a run was there and GitHub made no job of it for a quarter of an hour and more, three times in three days, and
 * no receipt said in which stretch the time went. Two stretches, and their sum:
 *
 *   `noJob`     from the run being made to the first of its jobs being made: GitHub has the run and no job of it.
 *   `toRunner`  from that job being made to its machine: the job is there and waits for a runner.
 *   `toStart`   from the run being made to the start of the first job that started: the two together, for the
 *               job that started first.
 *
 * `slowest` is the job of the run that waited longest for its machine, whichever it is. A run that was run again
 * is read from the start of its last attempt. What is not there yet is null. `late` says that the run had no job
 * for more than LATE seconds, or has none still after as long (`now`, in milliseconds); `window` is that stretch.
 */
export function waitsOf(run, jobs, now) {
  const from = ms(run.run_started_at) ?? ms(run.created_at);
  const secs = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
  const made = jobs.map((j) => ({ job: j, made: ms(j.created_at), started: gotRunner(j) ? ms(j.started_at) : null })).filter((x) => x.made !== null);
  const firstMade = made.length ? Math.min(...made.map((x) => x.made)) : null;
  const started = made.filter((x) => x.started !== null).sort((a, b) => a.started - b.started || a.made - b.made);
  const first = started[0] ?? null;
  const waited = started.map((x) => ({ name: x.job.name, seconds: secs(x.made, x.started) })).sort((a, b) => b.seconds - a.seconds);
  const noJob = secs(from, firstMade);
  const sofar = firstMade === null && from !== null && typeof now === "number" && !over(run) ? secs(from, now) : null;
  const late = (noJob ?? sofar ?? 0) > LATE;
  return {
    id: run.id,
    made: from === null ? null : new Date(from),
    first: first ? first.job.name : null,
    toStart: first ? secs(from, first.started) : null,
    noJob,
    noJobYet: sofar,
    toRunner: first ? secs(first.made, first.started) : null,
    slowest: waited[0] ?? null,
    late,
    window: late ? { from, to: firstMade ?? now } : null,
  };
}

/**
 * The jobs that were on machines while a run had no job: `others` are [{ run, jobs }], the other runs of the
 * repository of that time, `window` is { from, to } in milliseconds. A job counts when it had its machine before
 * the stretch ended and was not over before it began. Each as { run, workflow, event, job, labels, group }.
 */
export function besideOf(window, others) {
  const out = [];
  for (const { run, jobs } of others) {
    for (const j of jobs) {
      const [start, end] = [ms(j.started_at), ms(j.completed_at)];
      if (!gotRunner(j) || start === null || start >= window.to || (over(j) && end !== null && end <= window.from)) continue;
      out.push({ run: run.id, url: run.html_url, workflow: run.name ?? "", event: run.event ?? "", job: j.name, labels: Array.isArray(j.labels) ? j.labels : [], group: j.runner_group_name ?? "" });
    }
  }
  return out;
}

/**
 * The waits of some runs, read: [{ run, jobs }] in, [{ run, waits, beside }] out. Only for a run that is late are
 * the other runs of that time asked for; `beside` is then the jobs that were on machines, or `{ unread }` with
 * why they could not be read, and null for a run that is not late. Nothing is started and nothing is changed.
 */
export function readWaits(hub, pairs, now) {
  return pairs.map(({ run, jobs }) => {
    const waits = waitsOf(run, jobs, now);
    if (!waits.late) return { run, waits, beside: null };
    try {
      const others = hub.runsAround(waits.window.from, waits.window.to).filter((r) => r.id !== run.id && (!over(r) || (ms(r.updated_at) ?? Infinity) > waits.window.from));
      return { run, waits, beside: besideOf(waits.window, others.map((r) => ({ run: r, jobs: hub.jobs(r.id) }))), others: others.length };
    } catch (e) {
      return { run, waits, beside: { unread: e.message } };
    }
  });
}

const span = (s) => (s === null || s === undefined ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);
const pair = (p) => (p.median === null ? "—" : `${span(p.median)}, ${span(p.longest)}`);
const link = (run) => `[${run.id}](${run.html_url})`;
const tick = (text) => `\`${String(text).replace(/[^A-Za-z0-9._/@ -]/g, "")}\``;

/** A name as GitHub has it, as code in a table: what would end the code or the cell is left out. */
const code = (text) => `\`${String(text).replace(/[`|\r\n]/g, " ").trim()}\``;

/** The waits of some runs as Markdown: what `readWaits` gives. Empty for none. */
export function waitsText(read) {
  if (!read.length) return "";
  const out = ["### How long each run waited for its first job", ""];
  out.push(`- From GitHub's record of the runs and their jobs, read only; times are Sydney's. **No job yet**: from the run being made to the first of its jobs being made. **The job waited for its machine**: from that job being made to its start on a runner. **From the run to its first job's start** is the two together, for the job that started first. A run that was run again is read from the start of its last attempt.`);
  out.push(`- A run that had no job for more than ${span(LATE)} has a line of its own under the table, with the jobs of this repository that were on machines in that stretch and the labels of their runners.`);
  out.push("");
  out.push("| run | workflow | made | its first job | from the run to its first job's start | no job yet | the job waited for its machine | the longest a job of the run waited for its machine |");
  out.push("|---|---|---|---|---|---|---|---|");
  for (const { run, waits: w } of read) {
    const none = w.noJobYet !== null ? `**${span(w.noJobYet)}, and none yet**` : w.late ? `**${span(w.noJob)}**` : span(w.noJob);
    out.push(`| ${link(run)} | ${cell(run.name ?? "—")}${run.event ? ` (${String(run.event).replaceAll("_", " ")})` : ""}${run.run_attempt > 1 ? `, attempt ${run.run_attempt}` : ""} | ${clock(w.made)} | ${w.first ? code(w.first) : "—"} | ${span(w.toStart)} | ${none} | ${span(w.toRunner)} | ${w.slowest ? `${span(w.slowest.seconds)} (${code(w.slowest.name)})` : "—"} |`);
  }
  const late = read.filter((x) => x.waits.late);
  if (late.length) out.push("");
  for (const { run, waits: w, beside, others } of late) {
    const head = `- **Run ${link(run)} had no job for ${span(w.noJob ?? w.noJobYet)}**${w.noJob === null ? " and has none yet" : ""} (more than ${span(LATE)}): from ${clock(new Date(w.window.from))} to ${clock(new Date(w.window.to))}.${w.noJob === null ? "" : ` Its first job then waited ${span(w.toRunner)} for its machine.`}`;
    if (!beside || beside.unread) {
      out.push(`${head} The other runs of that time could not be read: ${cell(beside?.unread ?? "not asked for")}.`);
      continue;
    }
    if (!beside.length) {
      out.push(`${head} No job of this repository was on a machine in that stretch (${others} other run${others === 1 ? "" : "s"} of it looked at). Jobs of other repositories of the account are not seen from here.`);
      continue;
    }
    const byRun = new Map();
    for (const b of beside) byRun.set(b.run, [...(byRun.get(b.run) ?? []), b]);
    const labels = [...new Set(beside.map((b) => `${code(b.labels.join(", ") || "no label")}${b.group ? ` (the group ${cell(b.group)})` : ""}`))];
    out.push(`${head} In that stretch ${beside.length} job${beside.length === 1 ? "" : "s"} of ${byRun.size} other run${byRun.size === 1 ? "" : "s"} of this repository ${beside.length === 1 ? "was" : "were"} on machines, runner labels ${labels.join(", ")}: ${[...byRun.values()].map((jobs) => `[${jobs[0].run}](${jobs[0].url}) ${cell(jobs[0].workflow)} (${String(jobs[0].event).replaceAll("_", " ")}): ${jobs.map((b) => code(b.job)).join(", ")}`).join("; ")}. Jobs of other repositories of the account are not seen from here.`);
  }
  return `${out.join("\n")}\n`;
}

/** The samples a row's own list has, each with the list it is of: the short batch's are of the lists that mark them. */
const samplesOf = (row) => (row.role === "short" ? row.from : row.ids.map((id) => ({ id, list: row.list })));

/**
 * Of one commit, the samples that more than one run ran: told by the commit, the path of the sample's list and the
 * sample's name (ticket 831). `rows` as the receipt has them. Gives [{ list, ids, runs }], the runs in the order
 * they were made; a set of samples that the same runs ran is one entry.
 */
export function ranTwice(rows) {
  const ran = new Map();
  const add = (sample, run) => {
    const key = `${sample.list}\u0000${sample.id}`;
    const at = ran.get(key) ?? { ...sample, runs: new Map() };
    at.runs.set(run.id, run);
    ran.set(key, at);
  };
  for (const row of rows) {
    for (const run of [row.run, ...(row.also ?? []), ...(row.notWhole ?? []).map((x) => x.run)]) if (run) for (const sample of samplesOf(row)) add(sample, run);
    for (const other of row.others ?? []) for (const sample of other.ran) add(sample, other.run);
  }
  const out = new Map();
  for (const at of ran.values()) {
    if (at.runs.size < 2) continue;
    const runs = [...at.runs.values()].sort((a, b) => a.id - b.id);
    const key = `${at.list}\u0000${runs.map((r) => r.id).join(",")}`;
    const entry = out.get(key) ?? { list: at.list, ids: [], runs };
    entry.ids.push(at.id);
    out.set(key, entry);
  }
  return [...out.values()];
}

/**
 * Which list and which samples each run ran, as Markdown (ticket 831): the path of the list and the names of its
 * samples as the list has them at the commit where it is read, so that a run is named with its list wherever it is
 * given as the proof of something; and one line for the samples that more than one run of the commit ran.
 */
export function ranText(rows, sha) {
  const out = ["### Which list and which samples each run ran", ""];
  out.push("- A run is the proof of what its own list breaks, and of nothing else: where a run is given as the acceptance of a ticket, give the run **and the path of its list**, as each line below does.");
  for (const row of rows) {
    const run = row.run ? `run ${link(row.run)}` : "**no run**";
    if (row.role === "short") out.push(`- ${run}, **${SHORT}** (no path: the list is typed into the run, and the run's name says \`${TYPED}\`), ${row.from.length} sample${row.from.length === 1 ? "" : "s"}: ${row.from.map((x) => `${tick(x.id)} of ${tick(x.list)}`).join(", ")}. It is the proof of no list.`);
    else out.push(`- ${run}, ${tick(row.list)}, ${row.ids.length} sample${row.ids.length === 1 ? "" : "s"}: ${row.ids.map(tick).join(", ")}.`);
  }
  const twice = ranTwice(rows);
  const short = rows.find((row) => row.role === "short");
  const ofShortBatch = new Set([short?.run, ...(short?.also ?? [])].filter(Boolean).map((run) => run.id));
  for (const t of twice) {
    const meant = t.runs.length === 2 && t.runs.some((run) => ofShortBatch.has(run.id)) ? ` One of the two is ${SHORT}, which runs its samples before their own list does: as it is meant.` : "";
    out.push(`- **Ran more than once for ${tick(sha)}** (told only: nothing is held back for it): ${t.ids.map(tick).join(", ")} of ${tick(t.list)}, in runs ${t.runs.map(link).join(", ")}.${meant}`);
  }
  if (!twice.length) out.push(`- No sample of these lists ran more than once for ${tick(sha)}, as far as the runs looked at tell.`);
  return `${out.join("\n")}\n`;
}

/**
 * The receipt, as Markdown. `rows` has one entry a list, in the order they go: the short batch when the lists of
 * the commit mark a sample, then the lists as they were named: { list, role, run, jobs, ids, sent, by, also,
 * notWhole, untold }; `role` is "short", "first" or "other", `run` is null for a list with no run. The short batch
 * has no `list`, and in `from` the list each of its samples is marked in. `unnamed` and `cut` count the runs that
 * were not looked at; `order` has, for the short batch and for the first list, the moment its last sample had a
 * machine and the moment the next list was triggered.
 */
export function receipt({ sha, listCommit, by, at, ci, rows, unnamed, cut, order, waits }) {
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
  const named = rows.filter((row) => row.role !== "short").length;
  const nameOf = (row) => (row.role === "short" ? `**${SHORT}**` : `${tick(row.list)}${row.role === "first" && named > 1 ? " (the first)" : ""}`);
  const of = (row) => (row.role === "short" ? SHORT : tick(row.list));
  rows.forEach((row) => {
    const name = nameOf(row);
    if (!row.run) return out.push(`| ${name} | **no run** | ${row.held ? cell(row.held) : "—"} | — | — | — | — | ${row.ids.length} | — | — | — | — |`);
    const t = timesOf(row.run, row.jobs, row.ids);
    out.push(`| ${name} | ${link(row.run)} | ${row.sent ? "**started now**" : "was there"} | ${cell(row.by ?? "not said")} | ${clock(t.triggered)} | ${how(row.run)}${over(row.run) ? "" : `, ${t.withRunner} of ${t.samples} samples on a machine`}${row.run.run_attempt > 1 ? `, attempt ${row.run.run_attempt}` : ""} | ${span(t.planWaited)} | ${t.samples} | ${pair(t.sampleWaited)} | ${pair(t.sampleRan)} | ${span(t.onRunners)} | ${span(t.whole)} |`);
  });
  out.push("");
  out.push(`- **The three parts of a run apart**, each with how long it was queued and how long it ran, from GitHub's record of the jobs. The list's job (\`${PLAN}\`) is queued from the trigger of the run to its machine. A sample's job is queued from the moment GitHub made the job, which is when the list was read, to its machine. The table's job (\`${TABLE}\`) is queued from the moment GitHub made it, which is when the last sample ended, to its machine. Ran: from a job's start to its end.`);
  out.push("");
  out.push("| list | the list's job: queued | ran | a sample's job: queued, median, longest | ran, median, longest | the table's job: queued | ran |");
  out.push("|---|---|---|---|---|---|---|");
  for (const row of rows) {
    if (!row.run) {
      out.push(`| ${nameOf(row)} | — | — | — | — | — | — |`);
      continue;
    }
    const p = partsOf(row.run, row.jobs, row.ids);
    out.push(`| ${nameOf(row)} | ${span(p.list.queued)} | ${span(p.list.ran)} | ${pair(p.samples.queued)} | ${pair(p.samples.ran)} | ${span(p.table.queued)} | ${span(p.table.ran)} |`);
  }
  out.push("");
  const short = rows.find((row) => row.role === "short");
  if (short) out.push(`- **The short batch** is the ${short.ids.length} sample${short.ids.length === 1 ? "" : "s"} that the lists of \`${LISTS}/\` mark \`"${MARK}": true\` at ${tick(listCommit)}: ${short.from.map((x) => `${tick(x.id)} of ${tick(x.list)}`).join(", ")}. They are started before every list in a run of their own, that list typed into the run; each runs once more with its own list.`);
  else out.push(`- No sample of the lists of \`${LISTS}/\` is marked \`"${MARK}": true\` at ${tick(listCommit)}: there is no short batch to go first, the lists go the first named alone and then the others, and no sample is left out for it.`);
  for (const o of order ?? []) {
    if (o.role === "short") out.push(`- The short batch went first: every sample of it had its machine at ${clock(o.lastRunner)}; the list after it was triggered at ${clock(o.next)}.`);
    else out.push(`- The order: every sample of the first list had its machine at ${clock(o.lastRunner)}; the first of the other lists was triggered at ${clock(o.next)}.`);
  }
  for (const row of rows) {
    for (const run of row.also ?? []) out.push(`- ${of(row)} has one run more that is there: ${link(run)}.`);
    for (const x of row.notWhole ?? []) out.push(`- Not taken as there for ${of(row)}: run ${link(x.run)}, ${x.why}. Its samples were owed.`);
    for (const x of row.untold ?? []) out.push(`- Not told apart for ${of(row)}: run ${link(x.run)} read its list at ${tick(x.at)}, a name and not a commit: which content that was cannot be told now.`);
  }
  const grouped = rows.filter((row) => row.run && sampleJobsOf(row.jobs, row.ids).grouped);
  if (grouped.length) out.push(`- **Samples that share a job** (web#722). The short samples of a list run one after another in one job, and a sample has a machine when its job has one. For ${grouped.map((row) => `${of(row)} (${row.ids.length} sample${row.ids.length === 1 ? "" : "s"} in ${sampleJobsOf(row.jobs, row.ids).expected} job${sampleJobsOf(row.jobs, row.ids).expected === 1 ? "" : "s"})`).join(", ")} the times of **a sample's job** are of those jobs, once for each job; what each sample took of its job is in the table of the run.`);
  if (rows.some((row) => row.run?.run_attempt > 1)) out.push("- A run that was run again is read as its last attempt: the times are from the start of that attempt, and a job that was not run again brings the times of the attempt it ran in.");
  if (cut) out.push(`- GitHub gave ${cut} runs to the search, which is as many as it gives: runs older than those were not looked at.`);
  if (unnamed) out.push(`- ${unnamed} run${unnamed === 1 ? "" : "s"} of the last ${DAYS} days ${unnamed === 1 ? "has" : "have"} no name that tells the commit and the list (started before web#603, or with the list typed in by hand): not looked at.`);
  out.push("", ranText(rows, sha).trimEnd());
  if (waits?.length) out.push("", waitsText(waits).trimEnd());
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
  const texts = new Map();
  const dirs = new Map();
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
          if (files.get(key)) texts.set(f.sha, files.get(key).text);
        } catch (e) {
          if (!e.notFound) throw e;
          files.set(key, null);
        }
      }
      return files.get(key);
    },
    /**
     * The .json files a directory has in a commit, by name: [{ path, blob, text }]. None when the commit has no
     * such directory. A file that another commit has just so is not asked for again.
     */
    listsAt(dir, commit) {
      const key = `${commit}:${dir}`;
      if (!dirs.has(key)) {
        let entries = [];
        try {
          entries = api(`repos/${repo}/contents/${dir}?ref=${commit}`);
        } catch (e) {
          if (!e.notFound) throw e;
        }
        const lists = (Array.isArray(entries) ? entries : []).filter((f) => f?.type === "file" && typeof f.path === "string" && typeof f.sha === "string" && f.path.endsWith(".json"));
        lists.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
        dirs.set(key, lists.map((f) => ({ path: f.path, blob: f.sha, text: texts.get(f.sha) ?? this.fileAt(f.path, commit)?.text ?? "" })));
      }
      return dirs.get(key);
    },
    ciRuns: (sha) => pages(`repos/${repo}/actions/workflows/${CI}/runs?head_sha=${sha}`, "workflow_runs"),
    /** The runs of the workflow since a day, the newest first. */
    brokenRuns: (since) => pages(`repos/${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&created=${encodeURIComponent(`>=${since}`)}`, "workflow_runs"),
    run: (id) => api(`repos/${repo}/actions/runs/${id}`),
    /** The runs of the repository, of every workflow, that were made in the six hours before a moment or up to another. */
    runsAround: (from, to) => pages(`repos/${repo}/actions/runs?created=${encodeURIComponent(`${new Date(from - 6 * 3600e3).toISOString().slice(0, 19)}Z..${new Date(to).toISOString().slice(0, 19)}Z`)}`, "workflow_runs"),
    jobs: (id) => pages(`repos/${repo}/actions/runs/${id}/jobs`, "jobs"),
    /** Starts a run. What it is given goes to `gh` as arguments, never through a shell. */
    /** A list of the repository is named (`list`); the short batch is typed in (`typed`), and has no path. */
    start({ workflowRef, sha, list, typed, listRef, pr, by }) {
      call(["workflow", "run", WORKFLOW, "--repo", repo, "--ref", workflowRef, "-f", `sha=${sha}`, "-f", typed ? `list_json=${typed}` : `list=${list}`, "-f", `list_ref=${listRef}`, ...(pr ? ["-f", `pr=${pr}`] : []), "-f", `by=${by}`]);
    },
  };
}

const day = (date) => date.toISOString().slice(0, 10);

/**
 * The short batch of a commit's lists: the samples they mark, put together as one list, in the order of the
 * lists' names and of the samples in a list. `files` are the lists, [{ path, text }]. The mark is left out of the
 * list that is made, so that every copy of the workflow's tool reads it. null when no sample is marked.
 *
 * This is the one place that says whether a short batch goes before the lists, and what is in it: on every commit
 * whose lists mark a sample, whoever sends and for whatever pull request (web#626). A list that cannot be read, a
 * name that two marked samples share, or a batch too long to type into a run is thrown as a fault of the lists
 * (`ofTheLists`): nothing is started then, so that no marked sample is passed over unseen.
 */
export function shortBatchOf(files) {
  const fault = (text) => Object.assign(new Error(text), { ofTheLists: true });
  const from = [];
  for (const file of files) {
    let samples;
    try {
      samples = readList(file.text).samples;
    } catch (e) {
      throw fault(`${file.path}: ${e.message.split("\n")[0]}`);
    }
    for (const sample of samples) if (sample[MARK] === true) from.push({ list: file.path, sample });
  }
  if (!from.length) return null;
  for (const [i, x] of from.entries()) {
    const first = from.find((y) => y.sample.id === x.sample.id);
    if (from.indexOf(first) !== i) throw fault(`${SHORT}: the sample ${x.sample.id} is marked in ${first.list} and in ${x.list}, and one run has a name once`);
  }
  if (from.length > MOST) throw fault(`${SHORT} has ${from.length} samples: one run takes ${MOST} at most`);
  const json = JSON.stringify({ samples: from.map(({ sample }) => Object.fromEntries(Object.entries(sample).filter(([word]) => word !== MARK))) });
  if (json.length > MOST_TYPED) throw fault(`${SHORT} is ${json.length} characters as a list: more than the ${MOST_TYPED} that are typed into a run`);
  return { json, ids: from.map((x) => x.sample.id), from: from.map((x) => ({ id: x.sample.id, list: x.list })) };
}
const shortBatchAt = (hub, commit) => shortBatchOf(hub.listsAt(LISTS, commit));

/** The samples a row's list has at another commit, each with the list it is of: [] when it cannot be read there. */
function samplesAt(hub, row, commit) {
  try {
    if (row.role === "short") return shortBatchAt(hub, commit)?.from ?? [];
    const file = hub.fileAt(row.list, commit);
    return file ? readList(file.text).samples.map((sample) => ({ id: sample.id, list: row.list })) : [];
  } catch {
    return [];
  }
}

/** Whether a run's name is that of a short batch: a list typed in, and a commit where its marks were read. */
const ofShort = (title) => Boolean(title) && !title.list && SHA.test(title.listRef);

/**
 * The lists as the commit has them, in the order they go, and the runs that are there for them. Starts nothing.
 * The short batch stands before the lists that were named, when the lists of the commit mark a sample.
 */
function look(hub, { sha, lists, listCommit, now }) {
  const faults = [];
  let short = null;
  try {
    short = shortBatchAt(hub, listCommit);
  } catch (e) {
    if (!e.ofTheLists) throw e;
    faults.push(e.message);
  }
  const rows = lists.map((list) => {
    const file = hub.fileAt(list, listCommit);
    if (!file) return faults.push(`${list} is not a file of ${listCommit}`), null;
    try {
      const samples = readList(file.text).samples;
      return { list, role: list === lists[0] ? "first" : "other", blob: file.blob, ids: samples.map((s) => s.id), samples };
    } catch (e) {
      return faults.push(`${list}: ${e.message.split("\n")[0]}`), null;
    }
  });
  if (faults.length) return { faults: [...new Set(faults)] };
  if (short) rows.unshift({ list: null, role: "short", typed: short.json, ids: short.ids, from: short.from, samples: readList(short.json).samples });
  const runs = hub.brokenRuns(day(new Date(now - DAYS * 86400e3)));
  const told = runs.map((run) => ({ run, title: readTitle(run.display_title) }));
  let unnamed = told.filter((x) => !x.title || (!x.title.list && !ofShort(x.title))).length;
  /** Whether a commit's marked samples are those of this short batch: read again, as that commit has them. */
  const sameBatch = (row, commit) => {
    try {
      return shortBatchAt(hub, commit)?.json === row.typed;
    } catch (e) {
      if (!e.ofTheLists) throw e;
      return false;
    }
  };
  for (const row of rows) {
    Object.assign(row, { run: null, jobs: [], sent: false, by: null, also: [], notWhole: [], untold: [], others: [] });
    const mine = row.role === "short" ? (x) => ofShort(x.title) && x.title.sha === sha : (x) => x.title && x.title.sha === sha && x.title.list === row.list;
    // The oldest first: the run that was there first is the one a later one is told of.
    for (const { run, title } of told.filter(mine).reverse()) {
      const at = title.listRef ? (SHA.test(title.listRef) ? title.listRef : null) : run.head_sha;
      if (!at) {
        row.untold.push({ run, at: title.listRef });
        continue;
      }
      if (row.role === "short" ? !sameBatch(row, at) : hub.fileAt(row.list, at)?.blob !== row.blob) {
        // Another list by its content, so not this row's run. Which samples it ran is kept all the same: a sample
        // of this commit that ran there too is told in the receipt (ticket 831), and nothing is held back for it.
        const ran = samplesAt(hub, row, at);
        if (ran.length) row.others.push({ run, ran });
        continue;
      }
      const jobs = hub.jobs(run.id);
      // A list somebody typed in by hand beside a commit is not the short batch: its jobs are other samples'.
      if (row.role === "short" && !jobsAreOf(jobs, row.ids)) {
        unnamed++;
        continue;
      }
      const standing = standingOf(run, jobs, row.ids);
      if (!standing.there) row.notWhole.push({ run, why: standing.why });
      else if (row.run) row.also.push(run);
      else Object.assign(row, { run, jobs, by: title.by });
    }
  }
  return { rows, unnamed, cut: runs.length >= MOST_FOUND ? runs.length : 0, known: new Set(runs.map((r) => r.id)) };
}

/**
 * Whether the lists that are about to be started fit the commit that is to be broken (web#859): every text to find
 * is in its file exactly once, and every file of cases is there, as that commit has them on GitHub. `rows` are
 * those of `look`; one that has its run already is not read, nothing is started for it. Gives the faults, each
 * with its list, its sample, which edit of the sample it is and how many times the text is there.
 *
 * The run itself looks again, in its first job ("which samples"): that stays. Before this the tool only read a list
 * as a list, and a text that had moved was found out by the run, minutes later, with a head that then had to move
 * (run 52641059936, two samples of an older list whose line the pull request had rewritten).
 */
export function unfit(hub, rows, sha) {
  const read = (path) => hub.fileAt(path, sha)?.text ?? null;
  const faults = [];
  for (const row of rows) {
    if (row.run) continue;
    for (const sample of row.samples) {
      const of = row.role === "short" ? `${SHORT}, from ${row.from.find((x) => x.id === sample.id)?.list ?? "a list"}` : row.list;
      for (const f of faultsAgainst({ samples: [sample] }, read)) faults.push(`${of}: ${f}`);
    }
  }
  return [...new Set(faults)];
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
  // What is about to be started is held against the commit first (web#859): a sample that does not fit it would
  // only be found out by the run.
  const misfits = unfit(hub, state.rows, sha);
  if (misfits.length) return { code: 1, text: `REFUSED: nothing was started. The lists that would be started do not fit the commit ${sha}:\n${misfits.map((f) => `- ${f}`).join("\n")}\nThe lists are read at ${listCommit}; the files they change and their cases are read at ${sha}.\n` };

  // 1. The commit's own CI. Asked again before a list is started later: a run of it may have been started anew.
  // The runs of the commit's CI and their jobs are kept as they were read, for the waits of the receipt (web#818).
  let ciRead = [];
  const ciNow = () => {
    const runs = hub.ciRuns(sha);
    const read = [];
    const verdict = ciVerdict(runs, (id) => {
      const jobs = hub.jobs(id);
      read.push({ run: runs.find((r) => r.id === id), jobs });
      return jobs;
    });
    ciRead = read;
    return verdict;
  };
  const ci = ciNow();
  const refused = () => ({ code: 1, text: `REFUSED: the commit's own CI is not green, so nothing was started for ${sha}.\n${ci.lacking.map((l) => `- ${l}`).join("\n")}\nWhat is there for the lists already: the same words after \`receipt\`.\n` });
  if (!ci.ok) return refused();

  const at = new Date(deps.now());
  const waits = () => readWaits(hub, [...ciRead, ...state.rows.filter((row) => row.run).map((row) => ({ run: row.run, jobs: row.jobs }))], deps.now());
  const text = (more = {}) => receipt({ sha, listCommit, by, at, ci, rows: state.rows, unnamed: state.unnamed, cut: state.cut, order: [], waits: waits(), ...more });
  /** Starts the run of a list and finds it among the runs: by its name, and as one that was not there before. */
  const start = async (row) => {
    const title = titleOf({ sha, list: row.list, listRef: listCommit, by });
    const since = day(new Date(deps.now() - 86400e3));
    hub.start({ workflowRef, sha, list: row.list, typed: row.typed, listRef: listCommit, pr, by });
    deps.say(`started: ${row.list ?? SHORT}`);
    for (let tries = 0; tries < 30; tries++) {
      await deps.sleep(3000);
      const run = hub.brokenRuns(since).find((r) => !state.known.has(r.id) && r.display_title === title);
      if (run) {
        state.known.add(run.id);
        return Object.assign(row, { run, jobs: hub.jobs(run.id), sent: true, by });
      }
    }
    throw new Error(`${row.list ?? SHORT} was started, but its run is not among the runs of ${WORKFLOW} after 90 s: look at the list of runs before anything is started again`);
  };

  // 2 and 3. The short batch alone, then the first list alone, then the others: a list is started when it has no
  // run, and not before every sample of the lists that go alone before it has a machine.
  const groups = ["short", "first", "other"].map((role) => state.rows.filter((row) => row.role === role)).filter((group) => group.length);
  const gates = [];
  const order = [];
  /** Waits until every sample of a list that goes alone has its machine. Gives what `send` ends with when it does not. */
  const passed = async (gate) => {
    const what = gate.role === "short" ? "the short batch" : "the first list";
    const rest = gate.role === "short" ? "the lists after it" : "the other lists";
    const until = deps.now() + wait * 60e3;
    for (;;) {
      gate.run = hub.run(gate.run.id);
      gate.jobs = hub.jobs(gate.run.id);
      const t = timesOf(gate.run, gate.jobs, gate.ids);
      const plan = gate.jobs.find((j) => j.name === PLAN);
      if (t.lastRunner) {
        order.push({ role: gate.role, lastRunner: t.lastRunner, next: null });
        return null;
      }
      const held = over(plan) && plan.conclusion !== "success" ? `the job that reads ${what} ended ${how(plan)}` : over(gate.run) ? `the run of ${what} ended ${how(gate.run)} with ${t.withRunner} of ${t.samples} samples on a machine` : null;
      if (held) {
        for (const row of state.rows) if (!row.run) row.held = "not started";
        return { code: 1, text: `${text()}\nSTOPPED: ${held} (run ${gate.run.id}), so ${rest} were not started.\n` };
      }
      if (deps.now() >= until) {
        for (const row of state.rows) if (!row.run) row.held = "not started yet";
        return { code: 3, text: `${text()}\nNOT YET: after ${wait} min ${t.withRunner} of ${t.samples} samples of ${what} have a machine (run ${gate.run.id}). ${rest[0].toUpperCase()}${rest.slice(1)} were not started; the same command again goes on from here.\n` };
      }
      deps.say(`waiting: ${t.withRunner} of ${t.samples} samples of ${gate.list ?? SHORT} have a machine`);
      await deps.sleep(15000);
    }
  };
  for (const group of groups) {
    if (gates.length && group.some((row) => !row.run)) {
      for (const gate of gates.filter((g) => !order.some((o) => o.role === g.role))) {
        const ended = await passed(gate);
        if (ended) return ended;
      }
      // Looked at again: somebody else may have started one of them in the meantime, or the CI may have been run anew.
      const later = ciNow();
      if (!later.ok) {
        for (const row of state.rows) if (!row.run) row.held = "not started";
        return { code: 1, text: `${text()}\nSTOPPED: the commit's own CI is not green any more, so ${gates.at(-1).role === "short" ? "the lists after the short batch" : "the other lists"} were not started.\n${later.lacking.map((l) => `- ${l}`).join("\n")}\n` };
      }
      const again = looked();
      for (const row of group) {
        const now = again.rows.find((x) => x.list === row.list);
        if (!row.run && now.run) Object.assign(row, now);
      }
      for (const id of again.known) state.known.add(id);
    }
    for (const row of group) {
      if (row.run) continue;
      await start(row);
      for (const o of order) o.next ??= new Date(ms(row.run.created_at));
    }
    if (group[0].role !== "other") gates.push(group[0]);
  }
  // Looked at once more: a run somebody else started in the same moment is named in the receipt, not passed over.
  const last = looked();
  for (const row of state.rows) {
    const now = last.rows.find((x) => x.list === row.list);
    Object.assign(row, { also: [now.run, ...now.also].filter((r) => r && r.id !== row.run.id), notWhole: now.notWhole, untold: now.untold, others: now.others });
  }
  return { code: 0, text: text({ order: order.filter((o) => o.next) }) };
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
  const ciRuns = hub.ciRuns(sha).map((run) => ({ run, jobs: hub.jobs(run.id) }));
  const waits = readWaits(hub, [...ciRuns, ...state.rows.filter((row) => row.run).map((row) => ({ run: row.run, jobs: row.jobs }))], deps.now());
  return { code: state.rows.every((row) => row.run) ? 0 : 1, text: receipt({ sha, listCommit, by: null, at: new Date(deps.now()), ci: null, rows: state.rows, unnamed: state.unnamed, cut: state.cut, order: [], waits }) };
}

/** `waits`: the waits of runs named by their numbers, of whatever workflow (a CI started by hand, say), read only. */
export function waits(asked, deps) {
  const ids = asked.lists ?? [];
  const faults = [];
  if (!ids.length) faults.push("name a run: its number");
  for (const id of ids) if (!/^[1-9][0-9]{0,18}$/.test(id)) faults.push(`${id} is not the number of a run`);
  if (!REPO.test(asked.repo ?? "")) faults.push("--repo is to be owner/name");
  if (faults.length) return { code: 1, text: `${faults.map((f) => `- ${f}`).join("\n")}\n` };
  const hub = github(deps.gh, asked.repo);
  return { code: 0, text: waitsText(readWaits(hub, ids.map((id) => ({ run: hub.run(id), jobs: hub.jobs(id) })), deps.now())) };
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
    if (verb !== "send" && verb !== "receipt" && verb !== "waits") throw new Error("usage: node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by <who> [--pr <number>|none] [--list-ref <ref>] [--workflow-ref <ref>] [--repo <owner/name>] [--wait <minutes>] [--receipt <file>] <the first list> [<another list> …] | receipt --sha <40 hex digits> [--list-ref <ref>] [--repo <owner/name>] [--receipt <file>] <a list> [<another list> …] | waits [--repo <owner/name>] [--receipt <file>] <the number of a run> [<another> …]");
    const asked = argsOf(rest);
    if (!asked.repo) {
      const here = gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
      asked.repo = here.status === 0 ? String(here.stdout).trim() : "";
    }
    const { code, text } = verb === "send" ? await send(asked, deps) : verb === "waits" ? waits(asked, deps) : read(asked, deps);
    process.stdout.write(text);
    if (asked.receipt) writeFileSync(asked.receipt, text);
    process.exit(code);
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(1);
  }
}
