/* The package a release uploads, and the checks it has to pass first (web#99).

   node dev/release-tarball.mjs 1.2.3                              build the app as version 1.2.3, pack it, check the package.
                                                                   A drill: no tag, no GitHub Release, nothing is published.
   node dev/release-tarball.mjs --check <tar.gz> 1.2.3 [<commit>]  only check a package and the .sha256 beside it

   semantic-release loads this file as a plugin (.releaserc.json). Its `prepare` step runs once the next version
   is known and before the tag and the GitHub Release exist, so when a check throws the release stops with nothing
   published.

   One commit gives one package, byte for byte, whoever makes it and when. So the archive is written here and not
   by the system's `tar` and `gzip`, whose output differs from one system to the next (and a Mac's `tar` cannot
   sort): entries in byte order of their paths, time 0, owner 0:0 with no names, mode 644 for a file and 755 for a
   folder whatever they are on disk, and a gzip header with no name, no time and one fixed system byte.

   The reader is the system's `tar`, not this writer: the check sees the package the way the server unpacking it
   does. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** version.json's `name`, and the start of the package's file name. */
export const NAME = 'keepessence-web';

/** What .releaserc.json gives @semantic-release/github to upload: this release's package and its sha256. */
export const ASSETS = [`${NAME}-v*.tar.gz`, `${NAME}-v*.tar.gz.sha256`];

/** The package of a version: the contents of dist/, index.html at the top, no folder around them. */
export const tarballName = (version) => `${NAME}-v${version}.tar.gz`;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Everything under `dir` as paths from it with "/", a folder's ending in "/", in byte order: a folder comes
    before what is in it, and the order is the same on every system. */
function entries(dir) {
  const found = [];
  const walk = (folder, prefix) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        found.push(`${name}/`);
        walk(join(folder, entry.name), `${name}/`);
      } else if (entry.isFile()) found.push(name);
      else throw new Error(`${join(folder, entry.name)} is neither a file nor a folder, and the package holds nothing else`);
    }
  };
  walk(dir, '');
  return found.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

const filesOf = (dir) => entries(dir).filter((name) => !name.endsWith('/'));

/** One 512-byte ustar header. Nothing in it comes from the disk but the name and the size. */
function header(name, size) {
  const folder = name.endsWith('/');
  const block = Buffer.alloc(512);
  const path = Buffer.from(name);
  if (path.length > 100) throw new Error(`${name}: a path of more than 100 bytes does not fit this package's file names`);
  path.copy(block, 0);
  // an octal number that fills its field but for the NUL the zeroed block already ends it with
  const octal = (value, at, width) => block.write(value.toString(8).padStart(width - 1, '0'), at, 'latin1');
  octal(folder ? 0o755 : 0o644, 100, 8);
  octal(0, 108, 8); // owner
  octal(0, 116, 8); // group
  octal(size, 124, 12);
  octal(0, 136, 12); // time
  block.write(folder ? '5' : '0', 156, 'latin1');
  block.write('ustar\x0000', 257, 'latin1');
  // the checksum is of the header with its own field as eight spaces
  block.fill(' ', 148, 156);
  block.write(`${block.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148, 'latin1');
  return block;
}

/** `dir` as a tar archive. */
export function tarOf(dir) {
  const parts = [];
  for (const name of entries(dir)) {
    if (name.endsWith('/')) {
      parts.push(header(name, 0));
      continue;
    }
    const content = readFileSync(join(dir, name));
    parts.push(header(name, content.length), content, Buffer.alloc((512 - (content.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024)); // the end of an archive: two empty blocks
  return Buffer.concat(parts);
}

/** `dir` as the bytes of a .tar.gz. */
export function tarballOf(dir) {
  const packed = gzipSync(tarOf(dir), { level: 9 });
  // zlib writes no file name and no time. Byte 9 names the system it ran on (3 on Linux, 19 on a Mac): always 3.
  packed[9] = 3;
  return packed;
}

/** Writes `dir` to `tarball`, and beside it the .sha256 that `sha256sum -c` reads. Returns the sha256. */
export function writePackage(dir, tarball) {
  const packed = tarballOf(dir);
  const sum = sha256(packed);
  writeFileSync(tarball, packed);
  writeFileSync(`${tarball}.sha256`, `${sum}  ${basename(tarball)}\n`);
  return sum;
}

/** What a page has of code written into the page itself, one sentence for each; nothing when all its code is in
    files it loads. Three things are looked for, tag by tag, comments left out: a <script> without `src`, an
    attribute that handles an event (onclick=…), and an address that begins with `javascript:`. */
export function writtenIntoPage(html) {
  const found = [];
  for (const tag of html.replace(/<!--[\s\S]*?-->/g, '').match(/<[a-zA-Z][^>]*>/g) ?? []) {
    const shown = tag.length > 80 ? `${tag.slice(0, 77)}...` : tag;
    if (/^<script\b/i.test(tag) && !/\ssrc\s*=\s*["']?[^\s"'>]/i.test(tag)) found.push(`has a script written into it (${shown}): a page's script is a file it loads with src`);
    if (/\son[a-z]+\s*=/i.test(tag)) found.push(`handles an event in an attribute (${shown})`);
    if (/=\s*["']?\s*javascript:/i.test(tag)) found.push(`has a javascript: address (${shown})`);
  }
  return found;
}

/** Throws unless `tarball` is the package of `version`: its .sha256 is right, it unpacks, its version.json says
    this version and a commit (`commit`, when one is given), every file a page of it names is in it, and no page
    has code written into it (writtenIntoPage). With `dist`, the unpacked files must also be that folder's files,
    byte for byte. */
export function checkPackage(tarball, version, commit, dist) {
  let packed;
  try {
    packed = readFileSync(tarball);
  } catch {
    throw new Error(`${tarball} cannot be read`);
  }
  const sum = sha256(packed);
  let said;
  try {
    said = readFileSync(`${tarball}.sha256`, 'utf8');
  } catch {
    throw new Error(`${tarball}.sha256 cannot be read, so nothing says what the sha256 of the package should be`);
  }
  if (said !== `${sum}  ${basename(tarball)}\n`) {
    throw new Error(`${tarball}.sha256 does not say, as sha256sum writes it, that ${basename(tarball)} is ${sum}`);
  }

  const into = mkdtempSync(join(tmpdir(), 'ke-web-package-'));
  try {
    try {
      // through stdin: a path with a colon in it is another machine to GNU tar
      execFileSync('tar', ['-xzf', '-', '-C', into], { input: packed, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      if (e.code === 'ENOENT') throw new Error('`tar` is not installed, so the package cannot be checked');
      throw new Error(`${tarball} does not unpack: ${String(e.stderr ?? '').trim() || e.message}`);
    }
    const files = filesOf(into);

    let about;
    try {
      about = JSON.parse(readFileSync(join(into, 'version.json'), 'utf8'));
    } catch (e) {
      throw new Error(e.code === 'ENOENT' ? `${tarball} has no version.json at its top` : `version.json in ${tarball} is not JSON`);
    }
    if (about === null || typeof about !== 'object' || Array.isArray(about)) throw new Error(`version.json in ${tarball} is not an object`);
    if (about.name !== NAME) throw new Error(`${tarball}: version.json says name ${JSON.stringify(about.name)}, not "${NAME}"`);
    if (about.version !== version) {
      throw new Error(`${tarball}: version.json says version ${JSON.stringify(about.version)}, but this release is ${version} (tag v${version})`);
    }
    if (typeof about.commit !== 'string' || !/^[0-9a-f]{40}$/.test(about.commit)) {
      throw new Error(`${tarball}: version.json says commit ${JSON.stringify(about.commit)}, which is not a commit's full id`);
    }
    if (commit && about.commit !== commit) {
      throw new Error(`${tarball}: version.json says commit ${about.commit}, but this release is made from ${commit}`);
    }
    const more = Object.keys(about).filter((key) => !['name', 'version', 'commit'].includes(key));
    if (more.length) {
      throw new Error(`${tarball}: version.json also says ${more.join(', ')}. Only name, version and commit: anything else, a time above all, makes two builds of one commit differ`);
    }

    if (!files.includes('index.html')) throw new Error(`${tarball} has no index.html at its top`);
    let scripts = 0;
    // every page of the package, wherever it is in it: the app's two and any other .html that was packed
    for (const name of files.filter((file) => file.endsWith('.html'))) {
      const page = readFileSync(join(into, name), 'utf8');
      const [written] = writtenIntoPage(page);
      if (written) throw new Error(`${tarball}: ${name} ${written}`);
      for (const [, tag, address] of page.matchAll(/<(script|link)\b[^>]*?\s(?:src|href)="([^"]*)"/g)) {
        const url = new URL(address, 'http://package.invalid/');
        if (url.host !== 'package.invalid') continue; // another site's file is not the package's to hold
        const file = decodeURIComponent(url.pathname).slice(1);
        if (!files.includes(file)) throw new Error(`${tarball}: ${name} names ${address}, and the package has no ${file}`);
        if (name === 'index.html' && tag === 'script' && file.startsWith('assets/')) scripts += 1; // a built script: the build names it after its content
      }
    }
    if (!scripts) throw new Error(`${tarball}: index.html names no script under assets/, so this is not the built app`);

    if (dist) {
      const built = filesOf(dist);
      const missing = built.filter((name) => !files.includes(name));
      const extra = files.filter((name) => !built.includes(name));
      if (missing.length || extra.length) {
        throw new Error(`${tarball} unpacks to other files than ${dist} holds: missing ${missing.join(', ') || 'none'}; not built ${extra.join(', ') || 'none'}`);
      }
      for (const name of built) {
        if (!readFileSync(join(dist, name)).equals(readFileSync(join(into, name)))) throw new Error(`${tarball}: ${name} unpacks to other bytes than ${join(dist, name)}`);
      }
    }
    return { tarball: basename(tarball), sha256: sum, version: about.version, commit: about.commit, files: files.length };
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
}

/** Builds the app as `version` of `commit`, packs dist/ and checks that very package. */
export function packageRelease(version, commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()) {
  // what is uploaded and checked must have been made by this run, never left over from an earlier one
  for (const old of readdirSync(root)) {
    if (old.startsWith(`${NAME}-v`) && /\.tar\.gz(\.sha256)?$/.test(old)) rmSync(join(root, old));
  }
  const dist = join(root, 'dist');
  rmSync(dist, { recursive: true, force: true });
  // the same build as everyone's; vite.config.ts writes the two values into dist/version.json
  execFileSync('npm', ['run', 'build'], { cwd: root, env: { ...process.env, KE_VERSION: version, KE_COMMIT: commit }, stdio: 'inherit' });
  const tarball = join(root, tarballName(version));
  writePackage(dist, tarball);
  try {
    return checkPackage(tarball, version, commit, dist);
  } catch (e) {
    // a package that failed its check is not left where the next step, or a person, would take it for a good one
    rmSync(tarball, { force: true });
    rmSync(`${tarball}.sha256`, { force: true });
    throw e;
  }
}

const summary = (made) => `${made.tarball}: ${made.files} files, sha256 ${made.sha256}; version.json says version ${made.version}, commit ${made.commit}`;

/** The semantic-release step: runs after the next version is worked out, before anything is published. */
export function prepare(_config, { nextRelease, logger }) {
  logger.log('Building and packing the web app as %s, from %s', nextRelease.version, nextRelease.gitHead);
  logger.log(summary(packageRelease(nextRelease.version, nextRelease.gitHead)));
}

/** True when this file is the script node was started with, rather than a plugin semantic-release loads.
    Both sides as real paths: import.meta.url is one, process.argv[1] is whatever the caller typed, and through a
    symlink (on a Mac /tmp is one) the two differ. It must not throw: semantic-release loads this file too. */
function isTheCommand() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isTheCommand()) {
  const [first, second, third, fourth, ...rest] = process.argv.slice(2);
  try {
    if (first === '--check' && second && third && !rest.length) console.log(`ok: ${summary(checkPackage(second, third, fourth))}`);
    else if (first && !first.startsWith('-') && !second) console.log(`ok: ${summary(packageRelease(first))}`);
    else throw new Error('usage: node dev/release-tarball.mjs <x.y.z>   |   node dev/release-tarball.mjs --check <tar.gz> <x.y.z> [<commit>]');
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(1);
  }
}
