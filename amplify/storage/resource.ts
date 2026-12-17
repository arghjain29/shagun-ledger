import { defineStorage } from "@aws-amplify/backend";

/**
 * Notebook page photos (Amazon S3). Each signed-in person writes under
 * their own identity folder; the scan pipeline (Day 2) reads from here.
 */
export const storage = defineStorage({
  name: "shagunNotebooks",
  access: (allow) => ({
    "notebooks/{entity_id}/*": [
      allow.entity("identity").to(["read", "write", "delete"]),
    ],
  }),
});
