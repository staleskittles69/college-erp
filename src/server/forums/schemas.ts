import { z } from "zod";
import { FORUM_CATEGORIES } from "@/lib/forumCategories";
import { MAX_FORUM_MESSAGE, MAX_FORUM_NAME } from "./service";

export const ForumName = z
  .string("Forum name is required")
  .trim()
  .min(1, "Forum name is required")
  .max(MAX_FORUM_NAME, `Forum name must be ${MAX_FORUM_NAME} characters or fewer`);

export const ForumCategory = z.enum(FORUM_CATEGORIES);

export const ForumMessageText = z
  .string("Message text is required")
  .trim()
  .min(1, "Message text is required")
  .max(MAX_FORUM_MESSAGE, "Message is too long");
