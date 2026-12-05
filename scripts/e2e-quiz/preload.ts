/**
 * Bun preload for the quiz E2E test. Swaps only the device-only modules
 * (session storage, consent storage, expo image tools, Supabase-backed cache)
 * for thin stand-ins, so the app's real lib/ai.ts and lib/aiGateway.ts run
 * unchanged against the deployed proxy.
 */
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// tsconfig's "@/*" alias resolves before plugins, so swap the files on load.
plugin({
  name: "e2e-quiz-stubs",
  setup(build) {
    build.onLoad({ filter: /expo\/lib\/(supabase|aiConsent|imageOptimizer|quizCache)\.ts$/ }, (args) => {
      const name = /lib\/(\w+)\.ts$/.exec(args.path)![1];
      return { contents: readFileSync(join(import.meta.dir, "stubs", `${name}.ts`), "utf8"), loader: "ts" };
    });
  },
});
