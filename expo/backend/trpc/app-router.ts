import { createTRPCRouter } from "./create-context";
import { progressEmailRouter } from "./routes/progress-email";
import { revenueCatRouter } from "./routes/ad-entitlements";
import { verificationRouter } from "./routes/verification";
import { pushNotificationsRouter } from "./routes/push-notifications";

export const appRouter = createTRPCRouter({
  verification: verificationRouter,
  progressEmail: progressEmailRouter,
  revenueCat: revenueCatRouter,
  pushNotifications: pushNotificationsRouter,
});

export type AppRouter = typeof appRouter;
