import { createTRPCRouter } from "./create-context";
import { progressEmailRouter } from "./routes/progress-email";
import { revenueCatRouter } from "./routes/ad-entitlements";
import { verificationRouter } from "./routes/verification";
import { pushNotificationsRouter } from "./routes/push-notifications";
import { reconciliationRouter } from "./routes/reconciliation";

export const appRouter = createTRPCRouter({
  verification: verificationRouter,
  progressEmail: progressEmailRouter,
  revenueCat: revenueCatRouter,
  pushNotifications: pushNotificationsRouter,
  reconciliation: reconciliationRouter,
});

export type AppRouter = typeof appRouter;
