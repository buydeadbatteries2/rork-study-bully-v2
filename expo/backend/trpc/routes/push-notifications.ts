import * as z from "zod";
import { createTRPCRouter, publicProcedure } from "../create-context";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

type ExpoPushMessage = {
  to: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  priority?: "default" | "normal" | "high";
  channelId?: string;
};

async function sendExpoPush(messages: ExpoPushMessage[]): Promise<void> {
  if (messages.length === 0) {
    console.log("[pushNotifications] No messages to send");
    return;
  }
  console.log("[pushNotifications] Sending", messages.length, "expo push message(s)");
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });
    const text = await res.text();
    console.log("[pushNotifications] Expo push response status:", res.status, "body:", text.slice(0, 500));
  } catch (e) {
    console.log("[pushNotifications] Expo push send error:", e);
  }
}

export const pushNotificationsRouter = createTRPCRouter({
  sendToUser: publicProcedure
    .input(
      z.object({
        userId: z.string().min(1),
        title: z.string().min(1),
        body: z.string().min(1),
        data: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      console.log("[pushNotifications.sendToUser] target user:", input.userId, "title:", input.title);
      const { data, error } = await ctx.supabase
        .from("user_push_tokens")
        .select("expo_push_token")
        .eq("user_id", input.userId);

      if (error) {
        console.log("[pushNotifications.sendToUser] token query error:", error.message);
        return { sent: 0, error: error.message };
      }

      const tokens = (data ?? [])
        .map((row) => (row as { expo_push_token: string | null }).expo_push_token)
        .filter((t): t is string => typeof t === "string" && t.length > 0);

      if (tokens.length === 0) {
        console.log("[pushNotifications.sendToUser] no tokens registered for user");
        return { sent: 0 };
      }

      const messages: ExpoPushMessage[] = tokens.map((token) => ({
        to: token,
        title: input.title,
        body: input.body,
        data: input.data ?? {},
        sound: "default",
        priority: "high",
      }));

      await sendExpoPush(messages);
      return { sent: messages.length };
    }),
});
