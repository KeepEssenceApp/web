// A host the core hands out that is this machine's own loopback address (web#523).
//
// The core gives the host part of an assistant's redirect address in two places: `redirect_host` of an authorization
// request (the allow page) and `runs_at` of an assistant (the list in Settings). For a program on the person's own
// machine that is `localhost:50250`: an address that means nothing to them, with a port that differs every time.
// The two pages say a sentence instead and show neither the address nor the port. What the core gives is unchanged.
//
// What the core gives is already written one way: lower case, the IPv4 address in four parts, the IPv6 address short
// and in square brackets, no scheme and no path, and the port only when it is not the scheme's own (`localhost` for
// `http://localhost/cb`). So only that writing is taken, and strictly: when in doubt it is not loopback, and the host
// is shown as before, which is never wrong.
//   - the host is exactly `localhost`, `127.0.0.1` or `[::1]`: the three an http redirect address may have. Not the
//     rest of 127.0.0.0/8, not another writing of the same address (`LOCALHOST`, `127.1`, `[0:0:0:0:0:0:0:1]`), not
//     a name that only starts like one (`localhost.evil.com`, `127.0.0.1.evil.com`), not `localhost.`;
//   - then nothing, or `:` and a port: 1 to 65535 in digits with no zero in front, as the core reads a port.
// The page has only the host, not the scheme: `https://localhost:8443/cb` reads `localhost:8443` and is loopback too.

const HOST_AND_PORT = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::([1-9][0-9]{0,4}))?$/;

/** True when `host`, as the core gave it, is the loopback address of the machine it is read on. */
export function isLoopback(host: unknown): boolean {
  if (typeof host !== "string") return false;
  const m = HOST_AND_PORT.exec(host);
  return !!m && (m[1] === undefined || Number(m[1]) <= 65535);
}
