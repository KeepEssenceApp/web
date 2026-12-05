// dist/version.json: which release a build is. The server that serves the app answers it at /version.json.
//
// A release gives both values (dev/release-tarball.mjs sets KE_VERSION and KE_COMMIT). A build without them is
// a local one. Nothing else goes in, a time least of all: two builds of one commit are the same files.
export const versionJson = (env: Record<string, string | undefined>): string =>
  `${JSON.stringify({ name: "keepessence-web", version: env.KE_VERSION || "0.0.0-development", commit: env.KE_COMMIT || "" })}\n`;
