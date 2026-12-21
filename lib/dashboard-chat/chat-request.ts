import { z } from "zod";

export const dashboardChatBodySchema = z.object({
  threadId: z.string().uuid().nullish(),
  message: z.string().trim().min(1).max(4000),
  path: z.string().max(200).optional(),
  search: z.string().max(300).optional(),
});
