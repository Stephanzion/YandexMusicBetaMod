import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// The vibe patch is kept as plain ESM (no TypeScript) so it can also be run
// standalone with `node src/patcher/vibe/disable-yandex-vibe-animation.mjs
// --check|--apply <extracted-app>`. Bun/Node can import it via createRequire
// without any build step.
const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const vibePatchModule = require(path.join(__dirname, "vibe", "disable-yandex-vibe-animation.mjs"));

export interface VibePatchResult {
  changedFiles: string[];
  counts: { shader: number; fallback: number };
  applied: boolean;
}

/**
 * Disable the "My Wave" WebGL visualizer and its looping-video fallback in an
 * extracted app directory by replacing both exports with a static empty div.
 *
 * Fail-closed: throws (writing nothing) when the expected signatures are not
 * found exactly once, so an unknown Yandex Music version aborts the build
 * instead of shipping a half-patched app. Only ever run on the modded build
 * directory (`.versions/<version>/mod`), never on a signed install.
 */
export async function disableVibeAnimation(root: string): Promise<VibePatchResult> {
  return vibePatchModule.patchExtractedApp(root, { apply: true });
}
