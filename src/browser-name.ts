// How a browser is named from the text it gives of itself (`navigator.userAgent`, the `User-Agent` header): one way,
// for the name a sign-in gives its device (`SignIn.tsx`) and for who came with a key (web#631). Nothing here reads the
// page.

/** The browser and the system a browser's own text names; each null (the browser) or empty (the system) when it names none this page knows. */
export function browserOf(ua: string): { browser: string | null; os: string } {
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return { browser, os };
}

/** "Chrome · Linux": the name a device signing in here gives itself. A browser this page does not know is "Web". */
export function deviceNameOf(ua: string): string {
  const { browser, os } = browserOf(ua);
  return os ? `${browser ?? "Web"} · ${os}` : (browser ?? "Web");
}

/** The most characters of a caller's own text that are shown when it is not a browser this page knows. */
export const CALLER_MAX = 40;

/**
 * Who came with a key, as it is shown (the line "Last used: …", the key's record, the question before it is revoked).
 * The core gives what the caller said of itself. A browser says a whole line ("Mozilla/5.0 (X11; Linux x86_64) …"):
 * that is shown as a sign-in names its device, "Chrome · Linux". Anything else ("Claude Code", "node", "curl/8.5") is
 * shown as it is, and cut to `CALLER_MAX` characters, the "…" at its end one of them, when it is longer. Null with
 * nothing to show.
 */
export function callerSaid(raw: string | null | undefined): string | null {
  const said = raw?.trim();
  if (!said) return null;
  if (/^Mozilla\/\d/.test(said)) {
    const { browser, os } = browserOf(said);
    if (browser) return os ? `${browser} · ${os}` : browser;
  }
  const chars = Array.from(said);
  return chars.length > CALLER_MAX ? `${chars.slice(0, CALLER_MAX - 1).join("").trimEnd()}…` : said;
}
