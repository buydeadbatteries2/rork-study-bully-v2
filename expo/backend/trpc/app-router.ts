import { createTRPCRouter } from "./create-context";
import { progressEmailRouter } from "./routes/progress-email";
import { revenueCatRouter } from "./routes/ad-entitlements";
import { verificationRouter } from "./routes/verification";

export const appRouter = createTRPCRouter({
  verification: verificationRouter,
  progressEmail: progressEmailRouter,
  revenueCat: revenueCatRouter,
});

export type AppRouter = typeof appRouter;
