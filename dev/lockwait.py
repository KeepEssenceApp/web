#!/usr/bin/env python3
"""Wall-clock waiting on imac's browser lock (web#722). Reads only; python3 -I, no dependencies.

It reads a copy of the lock's records (dev/e2e-lock.sh writes them), never the records where they are. How the copy
is made, what each number means and how a reading is done again: docs/e2e-lock.md, "等锁的读数怎么算". It is started
by hand: no workflow, no check and no test starts it. Python 3.9 or later.

  python3 -I dev/lockwait.py --selftest
  python3 -I dev/lockwait.py <dir with events.tsv runs.tsv holds.tsv> [--taken-at=<stamp>] [--window=<from>,<to>]
                             [--web-review=<beginning>] [--line=<line>] [--said=<from>,<to>] [--list] [--lines]
                             [--detail] [--long]
    --taken-at  the moment the records were copied (2026-12-28T12:28:01+1100); not given: now
    --window    the readings of a stretch, two stamps like the one above: C (the seconds in which some line
                waits), A and B, the longest wait of the lines that are not web reviews, and the seconds the web
                review lines had the lock. What is set side by side for two stretches (72 hours before a change
                and 72 hours after it)
    --web-review  with --window: which lines are the web reviews, by the beginning of the line's name. Not given:
                ke-review-web
    --line      the readings of one line of work (ke-review-web713), by itself and with all the others, in the
                window from its first request to its last exit; --said adds a window given by hand
    --list      with --line: its requests, one a line (no command, no path)
    --lines     how the names in `who` were put into lines
    --detail    the turns with a moment missing, and what runs.tsv and holds.tsv have that events.tsv has not
    --long      the stretch holds.tsv covers, by line; events.tsv day by day; the night's stretch apart

A request (申请) is one entry into the queue: one `queued` line in events.tsv. Its four moments:
  queued   events.tsv `queued`.at        = runs.tsv queued_from = holds.tsv queued_at
  locked   events.tsv `locked`.at        = runs.tsv lock_at     = holds.tsv locked_at
  released events.tsv `released`.at, for a part `part-ended`.at = runs.tsv ended_at = holds.tsv released_at
  exit     the same reading as released (dev/e2e-lock.sh reads the clock once in finish(), writes its lines and
           exits); a request that left the queue without the lock: events.tsv `left-queue`.at = runs.tsv ended_at;
           a run in parts: events.tsv `run-ended`.at = suites.tsv ended_at
A part that kept the lock (`kept`, then `locked` "waited 0 s (the lock was kept)") is a turn with the lock but
not a request: it never stood in the queue, its wait is 0 s.

Waiting of a request = [queued, locked), or [queued, left) when it left without the lock, or [queued, snapshot)
when it still stood in the queue as the copy was taken. Whole seconds, half-open.
  old sum    = the lengths added up (two that wait side by side count twice)
  wall clock = the length of the union (side by side counts once)

A line (线) is one piece of work: a review of one pull request, a coder's work on one ticket, the night's suite.
It is read from the column `who`, which is the name the run was given (KE_E2E_WHO) in front of " @ " and the
checkout behind it; line_of() below is the whole rule, and --lines shows what every name was put into:
  ke-review-web713 (what the run is for)   -> ke-review-web713, a review; -ext<N>, -core<N>, -spec<N> alike
  ke-review…, ke-qa…, ke-probe…            -> the name's first word, a review
  nightly…                                 -> nightly
  a name that says coder and web#706 or ext#12, or web-706 -> coder web#706
  no name: the checkout says it (a directory review-web713-…: that review), else its last two directories
A web review line is a line whose name begins with ke-review-web (--web-review=<beginning> for another beginning).
Every other line is "not a web review": the coders' lines, the reviews of the extension and of anything else, the
night's suite and the rest.
"""
import sys, csv, re, datetime, collections

try:
    import zoneinfo
    SYD = zoneinfo.ZoneInfo('Australia/Sydney')
except Exception:  # no zone data: the records' own offset is used for the night's stretch
    SYD = None


def ts(s):
    return int(datetime.datetime.strptime(s, '%Y-%m-%dT%H:%M:%S%z').timestamp())


def fmt(t, tz=None):
    tz = tz or SYD or datetime.timezone(datetime.timedelta(hours=11))
    return datetime.datetime.fromtimestamp(t, tz).strftime('%m-%d %H:%M:%S')


# ---- intervals: lists of (a, b), half-open, whole seconds ----

def union(iv):
    out = []
    for a, b in sorted(x for x in iv if x[1] > x[0]):
        if out and a <= out[-1][1]:
            if b > out[-1][1]:
                out[-1] = (out[-1][0], b)
        else:
            out.append((a, b))
    return out


def length(iv):
    return sum(b - a for a, b in iv)


def clip(iv, lo, hi):
    return [(max(a, lo), min(b, hi)) for a, b in iv if min(b, hi) > max(a, lo)]


def intersect(A, B):
    """A and B merged (union()); the seconds that are in both."""
    out, i, j = [], 0, 0
    while i < len(A) and j < len(B):
        a, b = max(A[i][0], B[j][0]), min(A[i][1], B[j][1])
        if b > a:
            out.append((a, b))
        if A[i][1] < B[j][1]:
            i += 1
        else:
            j += 1
    return out


def most_at_once(iv):
    """(the most intervals open at one moment, the first moment it is so, for how many seconds in all)."""
    ev = []
    for a, b in iv:
        if b > a:
            ev.append((a, 1))
            ev.append((b, -1))
    ev.sort(key=lambda e: (e[0], e[1]))  # at the same second an end comes before a start
    n = best = 0
    at = None
    for t, d in ev:
        n += d
        if n > best:
            best, at = n, t
    secs, n, prev = 0, 0, None
    for t, d in ev:
        if prev is not None and n == best:
            secs += t - prev
        n += d
        prev = t
    return best, at, secs


def night(lo, hi):
    """02:00 up to 03:40 by Sydney's clock, each day between lo and hi."""
    tz = SYD or datetime.timezone(datetime.timedelta(hours=11))
    d = datetime.datetime.fromtimestamp(lo, tz).date() - datetime.timedelta(days=1)
    end = datetime.datetime.fromtimestamp(hi, tz).date() + datetime.timedelta(days=1)
    out = []
    while d <= end:
        a = int(datetime.datetime(d.year, d.month, d.day, 2, 0, tzinfo=tz).timestamp())
        b = int(datetime.datetime(d.year, d.month, d.day, 3, 40, tzinfo=tz).timestamp())
        out.append((a, b))
        d += datetime.timedelta(days=1)
    return clip(out, lo, hi)


# ---- who: a line of work ----

def line_of(who):
    """(line, family). The name in front of ' @ ' (KE_E2E_WHO) when there is one, else the checkout's last two
    directories. A review is one line per PR (ke-review-web713), a coder's work one line per ticket."""
    name, _, path = who.rpartition(' @ ')
    seg = [s for s in path.rstrip('/').split('/') if s]
    tail = '/'.join(seg[-2:])
    m = re.match(r'(ke-review-(?:web|ext|core|spec)\d+)', name)
    if m:
        return m.group(1), 'review'
    if re.match(r'ke-(review|qa|probe)', name):
        return re.split(r'[ (]', name)[0], 'review'
    if name.startswith('nightly') or (not name and 'nightly' in tail):
        return 'nightly', 'nightly'
    m = re.match(r'(?i)(?:ke[ -]v2[ -]coder|ke-coder|coder)[ -]*(web|ext)[#-]?(\d+)', name) or re.match(r'(web|ext)-(\d+)', name)
    if m:
        return 'coder %s#%s' % (m.group(1).lower(), m.group(2)), 'coder'
    for s in reversed(seg):
        m = re.match(r'review-((?:web|ext)\d+)-', s)
        if m:
            return 'ke-review-' + m.group(1), 'review'
    m = re.search(r'-(\d{3})$', seg[-1]) if seg else None
    if 'keepessence-v2' in seg and m:
        return 'coder web#' + m.group(1), 'coder'
    if name:
        return re.split(r'[ (]', name)[0], 'coder' if 'keepessence-v2' in seg else 'other'
    return tail, 'coder' if 'keepessence-v2' in seg else 'other'


# ---- the records ----

def table(path):
    with open(path, newline='') as f:
        r = csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE)
        head = next(r)
        return [dict(zip(head, row), _n=i + 2) for i, row in enumerate(r)]


class Turn:
    __slots__ = ('pid', 'who', 'part', 'cmd', 'queued', 'locked', 'released', 'left', 'kept', 'src', 'line',
                 'family', 'flag', 'ceil', 'n', 'runs', 'holds')

    def __init__(self, **k):
        for s in self.__slots__:
            setattr(self, s, None)
        self.kept = False
        for a, b in k.items():
            setattr(self, a, b)
        self.line, self.family = line_of(self.who)

    def wait(self, snap):
        """[queued, locked), [queued, left), or [queued, the copy) for one still in the queue. None: a part that kept the lock."""
        if self.kept:
            return None
        end = self.locked if self.locked is not None else self.left if self.left is not None else snap
        return (self.queued, end)

    def hold(self, snap):
        """[locked, released); [locked, the copy) for the turn that had the lock as the copy was taken. A turn
        whose end nobody wrote (killed outright, the machine went down) counts 0 s: when it ended is not known,
        only that it was before `ceil` (the next `locked` of anyone, or the moment it was found)."""
        if self.locked is None:
            return None
        if self.released is not None:
            return (self.locked, self.released)
        if self.flag == 'had the lock as the copy was taken':
            return (self.locked, snap)
        return (self.locked, self.locked)


def turns_of_events(ev):
    """One turn per `queued`, and one per part that kept the lock. Lines are read in the order they were written."""
    turns, cur, odd = [], {}, []
    for e in ev:
        at, what, pid = ts(e['at']), e['event'], e['pid']
        t = cur.get(pid)
        if what == 'queued':
            if t is not None and t.locked is not None and t.released is None:
                t.flag = 'no end written'
            elif t is not None and t.locked is None and t.left is None:
                t.flag = 'never got the lock, no line of leaving'
            t = Turn(pid=pid, who=e['who'], part=e['part'], cmd=e['command'], queued=at, src='events', n=e['_n'])
            turns.append(t)
            cur[pid] = t
        elif what == 'locked':
            if 'the lock was kept' in e['note']:
                t = Turn(pid=pid, who=e['who'], part=e['part'], cmd=e['command'], queued=at, locked=at, kept=True, src='events', n=e['_n'])
                turns.append(t)
                cur[pid] = t
            elif t is None or t.locked is not None:
                odd.append((e['_n'], 'locked without a queued line before it'))
            else:
                t.locked = at
                t.part = e['part']
        elif what in ('released', 'part-ended'):
            if t is None or t.locked is None:
                odd.append((e['_n'], what + ' without a turn that has the lock'))
            elif t.released is None:
                t.released = at
            elif t.released != at:
                odd.append((e['_n'], what + ' at another second than the part ended'))
        elif what == 'left-queue':
            if t is None or t.locked is not None:
                odd.append((e['_n'], 'left-queue without a waiting turn'))
            else:
                t.left = at
        elif what == 'not-released':
            if t is not None and t.locked is not None and t.released is None:
                t.flag = 'not-released (killed outright), found at ' + e['at']
                t.ceil = at
            else:
                odd.append((e['_n'], 'not-released without an open turn'))
        elif what in ('kept', 'run-ended', 'overdue', 'overdue-next'):
            pass
        else:
            odd.append((e['_n'], 'an event this script does not know: ' + what))
    return turns, odd


def close_open(turns):
    """A turn that has the lock and no end: the lock was its own at most until the next `locked` of anyone."""
    locks = sorted(t.locked for t in turns if t.locked is not None)
    for t in turns:
        if t.locked is not None and t.released is None and t.ceil is None:
            later = [x for x in locks if x > t.locked]
            if later:
                t.ceil = later[0]
                t.flag = t.flag or 'no end written'
            else:
                t.flag = 'had the lock as the copy was taken'
        if t.locked is None and t.left is None and not t.flag:
            t.flag = 'in the queue as the copy was taken'


def key(t):
    return (t.pid, t.queued, t.locked)


def cross(turns, runs, holds, since_runs, since_holds):
    """The same turns in runs.tsv and holds.tsv: which have no line there, which lines have no turn, which differ."""
    by = {key(t): t for t in turns}
    out = {'runs': collections.Counter(), 'holds': collections.Counter(), 'runs_only': [], 'holds_only': []}
    for r in runs:
        q = ts(r['queued_from'])
        if q < since_runs:
            continue
        k = (r['pid'], q, None if r['lock_at'] == '-' else ts(r['lock_at']))
        t = by.get(k)
        if t is None:
            out['runs_only'].append(r)
            continue
        t.runs = r
        end = ts(r['ended_at'])
        same = (end == (t.released if t.locked is not None else t.left))
        if t.locked is not None:
            same = same and int(r['queued_s']) == t.locked - t.queued and int(r['ran_s']) == end - t.locked
        else:
            same = same and int(r['queued_s']) == end - t.queued and r['exit'] == 'left-queue'
        out['runs']['same' if same else 'differ'] += 1
    for h in holds:
        q = ts(h['queued_at'])
        k = (h['pid'], q, None if h['locked_at'] == '-' else ts(h['locked_at']))
        t = by.get(k)
        if t is None:
            out['holds_only'].append(h)
            continue
        t.holds = h
        if h['released_at'] == '-':
            same = t.released is None
        else:
            same = ts(h['released_at']) == t.released and int(h['held_s']) == t.released - t.locked
        out['holds']['same' if same else 'differ'] += 1
    out['no_runs'] = [t for t in turns if t.runs is None and t.queued >= since_runs]
    out['no_holds'] = [t for t in turns if t.holds is None and (t.released or t.left or t.queued) >= since_holds]
    return out


def turns_of_runs(rows):
    """Turns that only runs.tsv knows (a copy of the lock's script from before events.tsv)."""
    out = []
    for r in rows:
        t = Turn(pid=r['pid'], who=r['who'], part='-', cmd=r['command'], queued=ts(r['queued_from']), src='runs', n=r['_n'], runs=r)
        if r['lock_at'] == '-':
            t.left = ts(r['ended_at'])
        else:
            t.locked = ts(r['lock_at'])
            t.released = ts(r['ended_at'])
        out.append(t)
    return out


# ---- the readings ----

def pct(a, b):
    return '%.1f%%' % (100.0 * a / b) if b else '-'


def reading(turns, lo, hi, snap, pick=None):
    """The readings of the turns that `pick` takes (all when None), cut to the window [lo, hi)."""
    mine = [t for t in turns if pick is None or pick(t)]
    waits = [(t, t.wait(snap)) for t in mine if not t.kept]
    cut = [(t, clip([w], lo, hi)) for t, w in waits]
    cut = [(t, c[0]) for t, c in cut if c]
    wall = union([c for _, c in cut])
    holds = [(t, clip([t.hold(snap)], lo, hi)) for t in mine if t.locked is not None]
    holds = [(t, c[0]) for t, c in holds if c]
    r = collections.OrderedDict()
    r['window_s'] = hi - lo
    r['requests'] = sum(1 for t, w in waits if lo <= t.queued < hi)
    r['requests_locked'] = sum(1 for t, w in waits if lo <= t.queued < hi and t.locked is not None)
    r['requests_left'] = sum(1 for t, w in waits if lo <= t.queued < hi and t.locked is None and t.left is not None)
    r['requests_waited'] = sum(1 for t, w in waits if lo <= t.queued < hi and w[1] > w[0])
    r['turns_kept'] = sum(1 for t in mine if t.kept and lo <= t.queued < hi)
    r['old_sum_s'] = sum(b - a for _, (a, b) in cut)
    r['rows_wait_s'] = sum(w[1] - w[0] for t, w in waits if lo <= t.queued < hi)
    r['rows_ran_s'] = sum(t.hold(snap)[1] - t.locked for t in mine if t.locked is not None and lo <= t.queued < hi)
    r['wall_s'] = length(wall)
    r['wall_pieces'] = len(wall)
    full = [(w[1] - w[0], t) for t, w in waits if lo <= t.queued < hi]
    r['longest_s'] = max([x for x, _ in full], default=0)
    r['longest_turn'] = max(full, key=lambda x: x[0])[1] if full else None
    r['most_at_once'] = most_at_once([c for _, c in cut])
    r['held_s'] = sum(b - a for _, (a, b) in holds)
    r['held_wall_s'] = length(union([c for _, c in holds]))
    r['holds'] = len(holds)
    nt = night(lo, hi)
    r['night_s'] = length(nt)
    r['night_wall_s'] = length(intersect(wall, union(nt)))
    r['night_old_sum_s'] = sum(length(intersect([c], union(nt))) for _, c in cut)
    r['night_held_s'] = sum(length(intersect([c], union(nt))) for _, c in holds)
    r['_wall'] = wall
    r['_cut'] = cut
    return r


def behind(turns, r, snap, own):
    """The waiting seconds of a reading, by who had the lock at that second: the own line, another, nobody."""
    all_holds = [(t, t.hold(snap)) for t in turns if t.locked is not None]
    wall_by, sum_by = collections.Counter(), collections.Counter()
    wall, cut = r['_wall'], r['_cut']
    for t, h in all_holds:
        if h[1] <= h[0]:
            continue
        w = length(intersect(wall, [h]))
        if w:
            wall_by[t.line] += w
        for _, c in cut:
            a, b = max(c[0], h[0]), min(c[1], h[1])
            if b > a:
                sum_by[t.line] += b - a
    out = {}
    for name, by, total in (('wall', wall_by, r['wall_s']), ('sum', sum_by, r['old_sum_s'])):
        o = sum(v for k, v in by.items() if k == own)
        other = sum(v for k, v in by.items() if k != own)
        out[name] = {'own': o, 'other': other, 'nobody': total - o - other, 'by': by.most_common()}
    return out


def held_by_line(turns, lo, hi, snap):
    by = collections.Counter()
    n = collections.Counter()
    for t in turns:
        if t.locked is None:
            continue
        c = clip([t.hold(snap)], lo, hi)
        if c:
            by[t.line] += c[0][1] - c[0][0]
            n[t.line] += 1
    return by, n


def overlaps(turns, snap):
    """Seconds in which two turns both have the lock by the records (there should be none)."""
    hs = sorted(t.hold(snap) for t in turns if t.locked is not None)
    bad, end = 0, None
    for a, b in hs:
        if end is not None and a < end:
            bad += min(b, end) - a
        end = b if end is None else max(end, b)
    return bad


# ---- a window: what is set side by side for two stretches ----

WEB_REVIEW = 'ke-review-web'


def window(turns, lo, hi, snap, web=WEB_REVIEW):
    """The readings of [lo, hi), each by reading() and behind() above.
    C: the seconds in which some line waits (all lines, the union). A: the wall-clock wait of each web review
    line by itself, added up over the lines. B: of A, the seconds behind another line's turn. The web review
    lines are those whose name begins with `web`; A and B are of those that have a request queued in the window.
    `snap` is the moment the records were copied (not the window's end): what is read whole and not cut to the
    window, the longest wait of one request and the turns of the requests queued in the window, is read up to it
    for a request that still waits and for a turn that still has the lock as the copy is taken."""
    def is_web(t):
        return t.line.startswith(web)

    o = collections.OrderedDict()
    lines = sorted({t.line for t in turns if is_web(t) and lo <= t.queued < hi})
    a = b = 0
    for ln in lines:
        r = reading(turns, lo, hi, snap, lambda t, ln=ln: t.line == ln)
        a += r['wall_s']
        b += behind(turns, r, snap, ln)['wall']['other']
    o['all'] = reading(turns, lo, hi, snap)
    o['web'] = reading(turns, lo, hi, snap, is_web)
    o['not_web'] = reading(turns, lo, hi, snap, lambda t: not is_web(t))
    o['groups'] = [(name, reading(turns, lo, hi, snap, pick)) for name, pick in (
        ('coder lines', lambda t: t.family == 'coder' and not is_web(t)),
        ('review lines that are not web reviews', lambda t: t.family == 'review' and not is_web(t)),
        ('the night\'s suite', lambda t: t.family == 'nightly' and not is_web(t)),
        ('other', lambda t: t.family == 'other' and not is_web(t)))]
    o['web_lines'] = lines
    o['A'], o['B'], o['C'] = a, b, o['all']['wall_s']
    return o


def window_end(a, b, first_ev, snap):
    """(the moment the window is read to, what is to be said of it). A window is read up to the copy at most."""
    notes = []
    if a < first_ev:
        notes.append('the window begins before the first line of events.tsv (%s): what came before that line is not read' % fmt(first_ev))
    if b > snap:
        notes.append('the window ends after the copy was taken: read up to the copy, %d s of the window\'s %d s' % (snap - a, b - a))
        b = snap
    return b, notes


# ---- self-check: a small made-up day, the numbers worked out by hand ----

def selftest():
    def stamp(s):
        return datetime.datetime.fromtimestamp(1_800_000_000 + s, datetime.timezone(datetime.timedelta(hours=11))).strftime('%Y-%m-%dT%H:%M:%S%z')

    rows = []

    def e(s, what, pid, who, note='', part='-'):
        rows.append({'at': stamp(s), 'event': what, 'pid': str(pid), 'who': who, 'part': part, 'note': note, 'command': 'x', '_n': len(rows) + 2})

    A, B, C = 'ke-review-web1 (a) @ /w/review-web1-aaaa/t', 'coder web#2 x @ /c/keepessence-v2/web-b-2', 'nightly @ /w/nightly-web/web'
    A2 = 'ke-review-web1 (b) @ /w/review-web1-aaaa/tp'
    # B1 has the lock 0..100. Three of A come side by side at 10, 20, 30.
    e(0, 'queued', 1, B); e(0, 'locked', 1, B, 'waited 0 s; ...')
    e(10, 'queued', 11, A); e(20, 'queued', 12, A2); e(30, 'queued', 13, A)
    e(100, 'released', 1, B, 'ran 100 s, exit 0')
    e(100, 'locked', 11, A, 'waited 90 s'); e(150, 'released', 11, A)
    e(150, 'locked', 12, A2, 'waited 130 s')
    e(155, 'left-queue', 13, A, 'after 125 s without the lock')      # A3 never has the lock
    e(160, 'released', 12, A2)
    e(200, 'queued', 14, A); e(200, 'locked', 14, A, 'waited 0 s')       # A4 does not wait
    e(210, 'queued', 2, B)
    e(260, 'released', 14, A); e(260, 'locked', 2, B, 'waited 50 s')
    e(280, 'queued', 15, A)
    e(300, 'released', 2, B); e(300, 'locked', 15, A, 'waited 20 s'); e(320, 'released', 15, A)
    # C in two parts, the lock kept between them; A6 waits behind its second part.
    e(400, 'queued', 3, C, part='1/2'); e(400, 'locked', 3, C, 'waited 0 s', '1/2')
    e(450, 'part-ended', 3, C, part='1/2'); e(450, 'kept', 3, C, 'between parts 1 and 2: nobody waits', '1/2')
    e(450, 'locked', 3, C, 'waited 0 s (the lock was kept); ...', '2/2')
    e(460, 'queued', 16, A)
    e(500, 'part-ended', 3, C, part='2/2'); e(500, 'released', 3, C, 'the last part has ended', '2/2'); e(500, 'run-ended', 3, C, part='2/2')
    e(500, 'locked', 16, A, 'waited 40 s'); e(510, 'released', 16, A)
    # D is killed outright with the lock (no line of its own); E gets the lock at 700. pid 11 comes again.
    e(600, 'queued', 4, B); e(600, 'locked', 4, B, 'waited 0 s')
    e(620, 'queued', 11, C); e(700, 'locked', 11, C, 'waited 80 s'); e(710, 'released', 11, C)

    turns, odd = turns_of_events(rows)
    close_open(turns)
    T0 = 1_800_000_000
    snap = T0 + 800
    checks = []

    def want(name, got, exp):
        checks.append((name, got, exp, got == exp))

    want('nothing odd in the made-up lines', odd, [])
    want('turns', len(turns), 12)
    want('lines', sorted(set(t.line for t in turns)), ['coder web#2', 'ke-review-web1', 'nightly'])
    r = reading(turns, T0, T0 + 510, snap, lambda t: t.line == 'ke-review-web1')
    want('A: requests', r['requests'], 6)
    want('A: got the lock', r['requests_locked'], 5)
    want('A: left the queue', r['requests_left'], 1)
    want('A: old sum 90+130+125+0+20+40', r['old_sum_s'], 405)
    want('A: wall clock [10,155)+[280,300)+[460,500)', r['wall_s'], 205)
    want('A: longest', r['longest_s'], 130)
    want('A: most at once, since when, for how long', r['most_at_once'], (3, T0 + 30, 70))
    want('A: seconds with the lock 50+10+60+20+10', r['held_s'], 150)
    b = behind(turns, r, snap, 'ke-review-web1')
    want('A wall: behind its own 50+5, behind others 90+20+40, nobody 0', (b['wall']['own'], b['wall']['other'], b['wall']['nobody']), (55, 150, 0))
    want('A sum: behind its own 50+55, behind others 90+80+70+20+40', (b['sum']['own'], b['sum']['other'], b['sum']['nobody']), (105, 300, 0))
    r = reading(turns, T0, T0 + 510, snap)
    want('all: requests', r['requests'], 9)
    want('all: old sum 405+50', r['old_sum_s'], 455)
    want('all: wall clock 205+50', r['wall_s'], 255)
    want('all: turns that kept the lock', r['turns_kept'], 1)
    want('all: seconds with the lock', r['held_s'], 390)
    want('all: by line', sorted(held_by_line(turns, T0, T0 + 510, snap)[0].items()), [('coder web#2', 140), ('ke-review-web1', 150), ('nightly', 100)])
    r = reading(turns, T0 + 50, T0 + 290, snap, lambda t: t.line == 'ke-review-web1')
    want('A cut to [50,290): wall clock 105+10', r['wall_s'], 115)
    want('A cut to [50,290): old sum 50+100+105+10', r['old_sum_s'], 265)
    d = [t for t in turns if t.pid == '4'][0]
    want('the killed turn: no end written, counted 0 s, the lock its own at most to the next locked (700)', (d.flag, d.hold(snap), d.ceil), ('no end written', (T0 + 600, T0 + 600), T0 + 700))
    want('no second with two holders', overlaps(turns, snap), 0)
    want('intervals: union', union([(5, 9), (1, 3), (2, 6), (9, 9), (20, 21)]), [(1, 9), (20, 21)])
    want('intervals: intersect', intersect([(1, 9), (20, 30)], [(0, 2), (8, 22)]), [(1, 2), (8, 9), (20, 22)])
    a = ts('2026-12-28T00:00:00+1100')
    want('the night of one day is 6000 s, 02:00 to 03:40', night(a, a + 86400), [(a + 7200, a + 13200)])
    # the same turns as runs.tsv would have them, one line taken out, one made up
    runs = []
    for t in turns:
        if t.pid == '4':
            continue
        end = t.released if t.locked is not None else t.left
        runs.append({'queued_from': stamp(t.queued - T0), 'lock_at': '-' if t.locked is None else stamp(t.locked - T0), 'ended_at': stamp(end - T0),
                     'queued_s': str((t.locked if t.locked is not None else end) - t.queued), 'ran_s': '-' if t.locked is None else str(end - t.locked),
                     'exit': 'left-queue' if t.locked is None else '0', 'who': t.who, 'pid': t.pid, 'command': 'x', '_n': 0})
    gone = runs.pop(2)
    runs.append({'queued_from': stamp(720), 'lock_at': stamp(720), 'ended_at': stamp(730), 'queued_s': '0', 'ran_s': '10', 'exit': '0', 'who': B, 'pid': '99', 'command': 'x', '_n': 0})
    x = cross(turns, runs, [], T0, T0)
    want('runs.tsv against the turns: same, only there, turns without a line (the one taken out, the killed one)',
         (x['runs']['same'], x['runs']['differ'], len(x['runs_only']), sorted(t.pid for t in x['no_runs'])), (10, 0, 1, sorted(['4', gone['pid']])))
    # --window on the same made-up day: A is the one web review line
    w = window(turns, T0, T0 + 510, snap)
    want('window: C (all lines, the union), A, B', (w['C'], w['A'], w['B']), (255, 205, 150))
    want('window: web review lines, their requests, waits added up, longest wait', (w['web_lines'], w['web']['requests'], w['web']['old_sum_s'], w['web']['longest_s']), (['ke-review-web1'], 6, 405, 130))
    want('window: web reviews with the lock, cut to the window and by the whole turns queued in it', (w['web']['held_s'], w['web']['rows_ran_s']), (150, 150))
    want('window: not a web review: longest wait (B waits 50 s behind A), wall clock', (w['not_web']['longest_s'], w['not_web']['wall_s']), (50, 50))
    want('window: by kind (requests, longest wait): coder, other reviews, the night, other',
         [(r['requests'], r['longest_s']) for _, r in w['groups']], [(2, 50), (0, 0), (1, 0), (0, 0)])
    # a window that begins and ends in the middle of turns: [50, 290). Three of A wait since 10, 20, 30 and B has
    # the lock since 0; A5 waits from 280 to 300 and B2 has the lock from 260 to 300.
    w = window(turns, T0 + 50, T0 + 290, snap)
    want('window [50,290): what began before it and what ends after it is cut to it: C 105+50+10, A 105+10, B 50+10', (w['C'], w['A'], w['B']), (165, 115, 60))
    want('window [50,290): requests are those queued in it (A4, B2, A5); the one that left was queued before', (w['all']['requests'], w['web']['requests'], w['web']['requests_left']), (3, 2, 0))
    want('window [50,290): web reviews with the lock: 50+10+60 cut to it, 60+20 by the whole turns queued in it', (w['web']['held_s'], w['web']['rows_ran_s']), (120, 80))
    # a request that left the queue without the lock (A3, 30 to 155): it waits until it leaves. In [150, 160) it
    # is the only one that waits. A and B are of the lines that have a request queued in the window: none has.
    w = window(turns, T0, T0 + 510, snap)
    want('window: the request that left without the lock is a request, and waited 125 s', (w['all']['requests_left'], w['web']['requests_left']), (1, 1))
    w = window(turns, T0 + 150, T0 + 160, snap)
    want('window [150,160): only the one that leaves at 155 waits: C 5; no web review line has a request queued in it: A 0, B 0',
         (w['C'], w['web_lines'], w['A'], w['B'], w['web']['old_sum_s']), (5, [], 0, 0, 5))
    # a part that kept the lock (the night's suite, 450 to 500) is a turn and no request; A6 waits behind it.
    w = window(turns, T0 + 400, T0 + 510, snap)
    want('window [400,510): the part that kept the lock is no request (the night: 1 request, 1 part kept, waited 0 s); A6 waits 40 s behind it',
         (w['groups'][2][1]['requests'], w['all']['turns_kept'], w['groups'][2][1]['longest_s'], w['C'], w['A'], w['B']), (1, 1, 0, 40, 40, 40))
    want('window [400,510): with the lock 50 + 50 (the part kept) + 10', w['all']['held_s'], 110)
    # a second made-up stretch: B has the lock 1000..1100; a web review and an extension's review wait behind it;
    # B comes again at 1140; a web review comes at 1160 and still stands in the queue as the copy is taken (1220).
    X = 'ke-review-ext5 (a) @ /w/review-ext5-bbbb/t'
    del rows[:]
    e(1000, 'queued', 21, B); e(1000, 'locked', 21, B, 'waited 0 s')
    e(1010, 'queued', 22, A); e(1020, 'queued', 23, X)
    e(1100, 'released', 21, B); e(1100, 'locked', 22, A, 'waited 90 s')
    e(1130, 'released', 22, A); e(1130, 'locked', 23, X, 'waited 110 s')
    e(1140, 'queued', 24, B)
    e(1150, 'released', 23, X); e(1150, 'locked', 24, B, 'waited 10 s')
    e(1160, 'queued', 25, A)
    e(1200, 'released', 24, B)
    turns2, odd2 = turns_of_events(rows)
    close_open(turns2)
    want('window 2: nothing odd, the lines, and the one still in the queue', (odd2, sorted(set(t.line for t in turns2)), [t.pid for t in turns2 if t.flag]),
         ([], ['coder web#2', 'ke-review-ext5', 'ke-review-web1'], ['25']))
    # the window ends at 1120, while the web review has the lock (1100..1130) and the extension's still waits
    w = window(turns2, T0 + 1000, T0 + 1120, T0 + 1220)
    want('window 2 [1000,1120): C [1010,1120), A [1010,1100), B (all of A is behind the coder\'s turn)', (w['C'], w['A'], w['B']), (110, 90, 90))
    want('window 2 [1000,1120): web reviews with the lock: 20 s cut to the window, 30 s by the whole turn', (w['web']['held_s'], w['web']['rows_ran_s']), (20, 30))
    want('window 2 [1000,1120): not a web review: the longest wait is whole (110 s, the lock came after the window), the wall clock is cut (100 s)',
         (w['not_web']['longest_s'], w['not_web']['longest_turn'].line, w['not_web']['wall_s']), (110, 'ke-review-ext5', 100))
    want('window 2 [1000,1120): by kind (requests, waits added up, longest): the extension\'s review is a review that is not a web review',
         [(r['requests'], r['old_sum_s'], r['longest_s']) for _, r in w['groups']], [(1, 0, 0), (1, 100, 110), (0, 0, 0), (0, 0, 0)])
    # a window that ends after the copy: read up to the copy; the one still in the queue waits until the copy
    hi, notes = window_end(T0 + 1000, T0 + 1300, T0 + 1000, T0 + 1220)
    want('window 2 [1000,1300), the copy at 1220: read up to the copy, and said', (hi - T0, len(notes)), (1220, 1))
    w = window(turns2, T0 + 1000, hi, T0 + 1220)
    want('window 2 up to the copy: C 120+10+60, A 90+60, B 90+40 (20 s of its wait nobody has the lock); the one in the queue has waited 60 s',
         (w['C'], w['A'], w['B'], w['web']['requests'], w['web']['requests_locked'], w['web']['longest_s']), (190, 150, 130, 2, 1, 90))
    want('a window that begins before the first line of the records: said', len(window_end(T0 + 900, T0 + 1100, T0 + 1000, T0 + 1220)[1]), 1)
    # a third made-up stretch, the copy taken (2100) after the window's end (2040): B has the lock 2000..2050; a
    # web review comes at 2010, gets the lock at 2050 and still has it at the copy; the extension's review comes
    # at 2020 and still stands in the queue at the copy.
    del rows[:]
    e(2000, 'queued', 30, B); e(2000, 'locked', 30, B, 'waited 0 s')
    e(2010, 'queued', 31, A); e(2020, 'queued', 32, X)
    e(2050, 'released', 30, B); e(2050, 'locked', 31, A, 'waited 40 s')
    turns3, odd3 = turns_of_events(rows)
    close_open(turns3)
    want('window 3: nothing odd; one has the lock and one is in the queue as the copy is taken', (odd3, sorted((t.pid, t.flag) for t in turns3 if t.flag)),
         ([], [('31', 'had the lock as the copy was taken'), ('32', 'in the queue as the copy was taken')]))
    w = window(turns3, T0 + 2000, T0 + 2040, T0 + 2100)
    want('window 3 [2000,2040), the copy at 2100: cut to the window C 30, A 30, B 30, web reviews with the lock 0 s, the wall clock of the others 20 s',
         (w['C'], w['A'], w['B'], w['web']['held_s'], w['not_web']['wall_s']), (30, 30, 30, 0, 20))
    want('window 3: what is whole is read up to the copy: the turn that still has the lock 50 s (2050 to 2100), the request that still waits 80 s (2020 to 2100)',
         (w['web']['rows_ran_s'], w['not_web']['longest_s'], w['not_web']['longest_turn'].line), (50, 80, 'ke-review-ext5'))
    # another beginning for the web reviews: the extension's review is the web review then
    w = window(turns2, T0 + 1000, T0 + 1120, T0 + 1220, 'ke-review-ext')
    want('window 2, --web-review=ke-review-ext: A is the extension\'s wait, the other is no web review', (w['web_lines'], w['A'], w['not_web']['longest_s'], w['C']), (['ke-review-ext5'], 100, 90, 110))
    # a window in which nothing is (the made-up day: everything in it has ended by 710)
    w = window(turns, T0 + 2000, T0 + 2100, T0 + 2100)
    want('an empty window: nothing waits, nothing has the lock, no line, no longest wait',
         (w['C'], w['A'], w['B'], w['web_lines'], w['all']['requests'], w['all']['held_s'], w['not_web']['longest_s'], w['not_web']['longest_turn']), (0, 0, 0, [], 0, 0, 0, None))
    import io, contextlib
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        show_window(w, 100, WEB_REVIEW)
    want('an empty window is printed, 12 lines', len(said.getvalue().splitlines()), 12)
    bad = [c for c in checks if not c[3]]
    for name, got, exp, ok in checks:
        print('%s  %s%s' % ('ok ' if ok else 'RED', name, '' if ok else '\n       got %r\n       exp %r' % (got, exp)))
    print('self-check: %d of %d' % (len(checks) - len(bad), len(checks)))
    return 0 if not bad else 1


# ---- printing ----

def show(title, r, note=''):
    print('### ' + title + (' ' + note if note else ''))
    w = r['window_s']
    print('  window %d s; requests %d (got the lock %d, left the queue %d, waited more than 0 s: %d); parts that kept the lock (no request) %d'
          % (w, r['requests'], r['requests_locked'], r['requests_left'], r['requests_waited'], r['turns_kept']))
    print('  old sum (each request\'s wait added up): %d s = %s of the window (cut to the window; as the rows of the requests queued in it have it: waited %d s, ran %d s, waited/(waited+ran) = %s)'
          % (r['old_sum_s'], pct(r['old_sum_s'], w), r['rows_wait_s'], r['rows_ran_s'], pct(r['rows_wait_s'], r['rows_wait_s'] + r['rows_ran_s'])))
    print('  wall clock (the union):                  %d s = %s of the window, in %d stretches' % (r['wall_s'], pct(r['wall_s'], w), r['wall_pieces']))
    m = r['most_at_once']
    lt = r['longest_turn']
    print('  most waiting at once: %d (first at %s, %d s in all); longest wait of one request: %d s (%s, queued %s)'
          % (m[0], fmt(m[1]) if m[1] else '-', m[2], r['longest_s'], lt.line if lt else '-', fmt(lt.queued) if lt else '-'))
    print('  with the lock: %d s in %d turns = %s of the window (the union: %d s)' % (r['held_s'], r['holds'], pct(r['held_s'], w), r['held_wall_s']))
    if r['night_s']:
        print('  of these in the night 02:00-03:40: the stretch %d s; wall clock waiting %d s; old sum %d s; with the lock %d s'
              % (r['night_s'], r['night_wall_s'], r['night_old_sum_s'], r['night_held_s']))


def show_window(o, w, web):
    al, wr, nw = o['all'], o['web'], o['not_web']
    print('  C. all lines: seconds in which some line waits (wall clock, the union): %d s = %s of the window' % (o['C'], pct(o['C'], w)))
    print('  A. web review lines: the wall-clock wait of each line, added up over the lines: %d s' % o['A'])
    print('  B. of A, behind another line\'s turn: %d s' % o['B'])
    print('  all lines: requests %d (got the lock %d, left the queue %d); waits added up (the old sum) %d s; with the lock %d s in %d turns'
          % (al['requests'], al['requests_locked'], al['requests_left'], al['old_sum_s'], al['held_s'], al['holds']))
    print('  web review lines (the name begins with %s) with a request queued in the window: %d%s' % (web, len(o['web_lines']), (': ' + ', '.join(o['web_lines'])) if o['web_lines'] else ''))
    print('  web review lines: requests %d; waits added up %d s; longest wait of one request %d s; with the lock %d s (cut to the window)'
          % (wr['requests'], wr['old_sum_s'], wr['longest_s'], wr['held_s']))
    print('  web review lines, the turns of the requests queued in the window, whole: %d s with the lock = %.1f min (the imac half of the total runner minutes)'
          % (wr['rows_ran_s'], wr['rows_ran_s'] / 60.0))
    lt = nw['longest_turn']
    print('  every line that is not a web review: longest wait of one request %d s (%s, queued %s); wall-clock wait %d s'
          % (nw['longest_s'], lt.line if lt else '-', fmt(lt.queued) if lt else '-', nw['wall_s']))
    for name, r in o['groups']:
        print('    %s: requests %d, waits added up %d s, wall-clock wait %d s, longest wait %d s' % (name, r['requests'], r['old_sum_s'], r['wall_s'], r['longest_s']))


def main(argv):
    if '--selftest' in argv:
        return selftest()
    if len(argv) < 2 or argv[1] in ('-h', '--help'):
        print(__doc__)
        return 2
    d = argv[1].rstrip('/')
    opt = dict(a.split('=', 1) for a in argv[2:] if a.startswith('--') and '=' in a)
    flags = set(a for a in argv[2:] if a.startswith('--') and '=' not in a)
    ev, runs, holds = table(d + '/events.tsv'), table(d + '/runs.tsv'), table(d + '/holds.tsv')
    snap = ts(opt['--taken-at']) if '--taken-at' in opt else int(datetime.datetime.now().timestamp())
    turns, odd = turns_of_events(ev)
    first_ev = ts(ev[0]['at'])
    first_hold = min(ts(h['released_at']) if h['released_at'] != '-' else ts(h['queued_at']) for h in holds)
    x = cross(turns, runs, holds, first_ev, first_hold)
    extra = turns_of_runs(x['runs_only'])
    allt = sorted(turns + extra, key=lambda t: (t.queued, t.locked if t.locked is not None else 1 << 62))
    close_open(allt)

    print('## the records')
    print('  events.tsv: %d lines, %s to %s; turns read from it: %d (requests %d, parts that kept the lock %d); lines that fit no turn: %d'
          % (len(ev), fmt(first_ev), fmt(ts(ev[-1]['at'])), len(turns), sum(1 for t in turns if not t.kept), sum(1 for t in turns if t.kept), len(odd)))
    for n, why in odd[:20]:
        print('    line %d: %s' % (n, why))
    print('  runs.tsv since %s: same four moments as events.tsv %d, differ %d; lines with no turn in events.tsv: %d; turns with no line in runs.tsv: %d'
          % (fmt(first_ev), x['runs']['same'], x['runs']['differ'], len(x['runs_only']), len(x['no_runs'])))
    print('  holds.tsv (first turn ended %s): same %d, differ %d; lines with no turn in events.tsv: %d; turns since then with no line in holds.tsv: %d'
          % (fmt(first_hold), x['holds']['same'], x['holds']['differ'], len(x['holds_only']), len(x['no_holds'])))
    c = collections.Counter(t.flag for t in allt if t.flag)
    print('  turns with a moment missing: %s' % (dict(c) or 'none'))
    print('  seconds with two holders by the records: %d' % overlaps(allt, snap))
    if '--detail' in flags:
        def brief(t):
            return '%s | %s | pid %s | part %s | queued %s | locked %s | released %s | left %s | %s' % (
                t.src, t.line, t.pid, t.part, fmt(t.queued), fmt(t.locked) if t.locked is not None else '-',
                fmt(t.released) if t.released is not None else '-', fmt(t.left) if t.left is not None else '-', t.flag or '')
        print('  -- turns with a moment missing')
        for t in allt:
            if t.flag:
                print('    ' + brief(t))
        print('  -- lines of runs.tsv with no turn in events.tsv, by line and day')
        cc = collections.Counter((line_of(r['who'])[0], r['queued_from'][:10]) for r in x['runs_only'])
        for k, v in sorted(cc.items(), key=lambda kv: kv[0][1]):
            print('    %s %s: %d' % (k[1], k[0], v))
        print('  -- turns with no line in runs.tsv')
        for t in x['no_runs']:
            print('    ' + brief(t))
        print('  -- turns since holds.tsv began with no line in it, by line')
        cc = collections.Counter(t.line for t in x['no_holds'])
        for k, v in cc.most_common():
            print('    %s: %d' % (k, v))
        print('  -- lines of holds.tsv with no turn in events.tsv: %d' % len(x['holds_only']))
        for h in x['holds_only']:
            print('    %s pid %s queued %s locked %s released %s' % (line_of(h['who'])[0], h['pid'], h['queued_at'], h['locked_at'], h['released_at']))

    if '--lines' in flags:
        print('## lines (who -> line), requests in events.tsv')
        cc = collections.Counter((t.family, t.line) for t in allt if not t.kept)
        for (fam, line), v in sorted(cc.items(), key=lambda kv: (kv[0][0], -kv[1])):
            print('  %-8s %-40s %d' % (fam, line, v))

    own = opt.get('--line')
    if own:
        mine = [t for t in allt if t.line == own]
        reqs = [t for t in mine if not t.kept]
        lo = min(t.queued for t in reqs)
        hi = max((t.released if t.locked is not None else t.left) or snap for t in mine)
        print('## the line %s' % own)
        print('  requests %d; first queued %s; last exit %s; checkouts: %s'
              % (len(reqs), fmt(lo), fmt(hi), ', '.join('%s x%d' % kv for kv in collections.Counter(t.who.rpartition(' @ ')[2].rstrip('/').split('/')[-1] for t in reqs).most_common())))
        print('  old way, no window: requests %d, turns with the lock %d, left the queue %d; seconds with the lock (sum of ran) %d; waited (sum, those that got the lock) %d; waited (sum, with those that left) %d; longest %d'
              % (len(reqs), sum(1 for t in mine if t.locked is not None), sum(1 for t in reqs if t.locked is None),
                 sum(t.hold(snap)[1] - t.locked for t in mine if t.locked is not None),
                 sum(t.locked - t.queued for t in reqs if t.locked is not None),
                 sum(t.wait(snap)[1] - t.queued for t in reqs), max(t.wait(snap)[1] - t.queued for t in reqs)))
        print('  the same requests in the other records: a line in runs.tsv with the same moments %d of %d; a line in holds.tsv %d of %d; a moment missing: %d'
              % (sum(1 for t in mine if t.runs is not None), len(mine), sum(1 for t in mine if t.holds is not None), len(mine), sum(1 for t in mine if t.flag)))
        print('  in parts: %d of its turns; kept the lock between parts: %d' % (sum(1 for t in mine if t.part != '-'), sum(1 for t in mine if t.kept)))
        for t in reqs:
            if t.locked is None:
                print('  left the queue: queued %s, left %s, after %d s' % (fmt(t.queued), fmt(t.left or snap), (t.left or snap) - t.queued))
        wins = [('first queued to last exit', lo, hi)]
        if '--said' in opt:
            a, b = opt['--said'].split(',')
            wins.insert(0, ('as said', ts(a), ts(b)))
        for name, a, b in wins:
            print('## window %s: %s to %s' % (name, fmt(a), fmt(b)))
            r = reading(allt, a, b, snap, lambda t: t.line == own)
            show('the line itself (it waits)', r)
            print('  the stretches in which it waits: ' + '; '.join('%s to %s (%d s)' % (fmt(x), fmt(y), y - x) for x, y in r['_wall'][:8]))
            busy = union([c for _, c in r['_cut']] + clip([t.hold(snap) for t in mine if t.locked is not None], a, b))
            print('  it waits or has the lock (the union): %d s = %s of the window; it waits and has not the lock itself: %d s = %s'
                  % (length(busy), pct(length(busy), b - a), length(busy) - r['held_wall_s'], pct(length(busy) - r['held_wall_s'], b - a)))
            bh = behind(allt, r, snap, own)
            for k, label in (('wall', 'wall clock'), ('sum', 'old sum')):
                v = bh[k]
                print('  %s by who had the lock at that second: its own turns %d s, other lines %d s, nobody by the records %d s' % (label, v['own'], v['other'], v['nobody']))
                print('    ' + '; '.join('%s %d' % kv for kv in v['by']))
            ra = reading(allt, a, b, snap)
            show('all lines together (someone waits)', ra)
            ro = reading(allt, a, b, snap, lambda t: t.line != own)
            show('the other lines only', ro)
            by, n = held_by_line(allt, a, b, snap)
            print('  with the lock, by line: ' + '; '.join('%s %d s (%s, %d turns)' % (k, v, pct(v, b - a), n[k]) for k, v in by.most_common()))
            fam = collections.Counter()
            for t in allt:
                if t.locked is not None:
                    cc = clip([t.hold(snap)], a, b)
                    if cc:
                        fam[t.family] += cc[0][1] - cc[0][0]
            print('  with the lock, by kind: ' + '; '.join('%s %d s (%s)' % (k, v, pct(v, b - a)) for k, v in fam.most_common()))
            if '--list' in flags:
                print('  -- the requests of the line: queued, waited, had the lock (s), checkout, part')
                for t in mine:
                    w = t.wait(snap)
                    print('    %s  wait %4s  ran %4s  %-4s %s %s' % (fmt(t.queued), '-' if w is None else w[1] - w[0], '-' if t.locked is None else t.hold(snap)[1] - t.locked,
                                                                  t.who.rpartition(' @ ')[2].rstrip('/').split('/')[-1], t.part, 'kept' if t.kept else ('left' if t.locked is None else '')))

    if '--window' in opt:
        a, b = (ts(x) for x in opt['--window'].split(','))
        web = opt.get('--web-review', WEB_REVIEW)
        print('## window %s to %s (%d s); the records were copied %s' % (fmt(a), fmt(b), b - a, fmt(snap)))
        b, notes = window_end(a, b, first_ev, snap)
        for note in notes:
            print('  ' + note)
        show_window(window(allt, a, b, snap, web), b - a, web)

    if '--long' in flags:
        tz = SYD or datetime.timezone(datetime.timedelta(hours=11))
        a = first_hold_start(holds)
        print('## the stretch holds.tsv covers: %s to the copy %s' % (fmt(a), fmt(snap)))
        ra = reading(allt, a, snap, snap)
        show('all lines', ra)
        nt = union(night(a, snap))
        day = complement(nt, a, snap)
        print('  outside the night (%d s): wall clock waiting %d s = %s; with the lock %d s = %s'
              % (length(day), ra['wall_s'] - ra['night_wall_s'], pct(ra['wall_s'] - ra['night_wall_s'], length(day)), ra['held_s'] - ra['night_held_s'], pct(ra['held_s'] - ra['night_held_s'], length(day))))
        fam = family_split(allt, a, snap, snap)
        print('  by kind: ' + '; '.join('%s: requests %d, old sum %d s, wall clock %d s (%s), with the lock %d s (%s)' % (k, v[1], v[2], v[3], pct(v[3], snap - a), v[0], pct(v[0], snap - a)) for k, v in fam.items()))
        print('  by line, the 14 with the most wall clock waiting:')
        print('    line | requests | left | old sum s | wall s | behind its own turns s | behind other lines s | nobody s | most at once | longest s | with the lock s')
        rows = []
        for line in sorted(set(t.line for t in allt)):
            r = reading(allt, a, snap, snap, lambda t, line=line: t.line == line)
            if r['requests'] or r['held_s']:
                rows.append((line, r, behind(allt, r, snap, line)))
        rows.sort(key=lambda x: -x[1]['wall_s'])
        for line, r, bh in rows[:14]:
            v = bh['wall']
            print('    %s | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d' % (line, r['requests'], r['requests_left'], r['old_sum_s'], r['wall_s'], v['own'], v['other'], v['nobody'], r['most_at_once'][0], r['longest_s'], r['held_s']))
        print('    lines in the stretch: %d; review lines: wall clock added up over the lines %d s, of it behind their own turns %d s, behind other lines %d s, nobody %d s'
              % (len(rows), sum(r['wall_s'] for l, r, b in rows if l.startswith('ke-review')), sum(b['wall']['own'] for l, r, b in rows if l.startswith('ke-review')),
                 sum(b['wall']['other'] for l, r, b in rows if l.startswith('ke-review')), sum(b['wall']['nobody'] for l, r, b in rows if l.startswith('ke-review'))))
        print('## by day (imac\'s clock), events.tsv from its first line to the copy')
        print('  day | window s | lines of events.tsv | requests | left | rows: waited s | cut: old sum s | wall s | wall % | most at once | longest s | with the lock s | lock % | night: wall s / lock s | outside the night: wall s (%) / lock s (%) | review: wall s, lock s | coder: wall s, lock s | nightly: lock s')
        d = datetime.datetime.fromtimestamp(first_ev, tz).date()
        d1 = datetime.datetime.fromtimestamp(snap, tz).date()
        per_day = collections.Counter(datetime.datetime.fromtimestamp(ts(e['at']), tz).date() for e in ev)
        while d <= d1:
            a = max(first_ev, int(datetime.datetime(d.year, d.month, d.day, tzinfo=tz).timestamp()))
            nd = d + datetime.timedelta(days=1)
            b = min(snap, int(datetime.datetime(nd.year, nd.month, nd.day, tzinfo=tz).timestamp()))
            r = reading(allt, a, b, snap)
            fam = family_split(allt, a, b, snap)

            def g(k, i):
                return fam[k][i] if k in fam else 0
            out_s = (b - a) - r['night_s']
            print('  %s | %d | %d | %d | %d | %d | %d | %d | %s | %d | %d | %d | %s | %d / %d | %d (%s) / %d (%s) | %d, %d | %d, %d | %d'
                  % (d.strftime('%m-%d'), b - a, per_day[d], r['requests'], r['requests_left'], r['rows_wait_s'], r['old_sum_s'], r['wall_s'], pct(r['wall_s'], b - a), r['most_at_once'][0], r['longest_s'],
                     r['held_s'], pct(r['held_s'], b - a), r['night_wall_s'], r['night_held_s'],
                     r['wall_s'] - r['night_wall_s'], pct(r['wall_s'] - r['night_wall_s'], out_s), r['held_s'] - r['night_held_s'], pct(r['held_s'] - r['night_held_s'], out_s),
                     g('review', 3), g('review', 0), g('coder', 3), g('coder', 0), g('nightly', 0)))
            d = nd
        r = reading(allt, first_ev, snap, snap)
        show('events.tsv, first line to the copy, all lines', r)
        gaps = []
        prev = None
        for e in ev:
            t = ts(e['at'])
            if prev is not None and t - prev > 6 * 3600:
                gaps.append((prev, t))
            prev = t
        print('  stretches of more than 6 h with no line in events.tsv: ' + ('; '.join('%s to %s (%d s)' % (fmt(x), fmt(y), y - x) for x, y in gaps) or 'none'))
    return 0


def first_hold_start(holds):
    return min(ts(h['queued_at']) for h in holds)


def complement(iv, lo, hi):
    out, at = [], lo
    for a, b in iv:
        if a > at:
            out.append((at, a))
        at = max(at, b)
    if hi > at:
        out.append((at, hi))
    return out


def family_split(turns, lo, hi, snap):
    out = collections.OrderedDict()
    for fam in ('review', 'coder', 'nightly', 'other'):
        r = reading(turns, lo, hi, snap, lambda t, fam=fam: t.family == fam)
        if r['requests'] or r['held_s']:
            out[fam] = (r['held_s'], r['requests'], r['old_sum_s'], r['wall_s'])
    return out


if __name__ == '__main__':
    sys.exit(main(sys.argv))
