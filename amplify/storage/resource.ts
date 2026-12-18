import { defineStorage } from "@aws-amplify/backend";
import { scanFunction } from "../functions/scan/resource";

/**
 * Notebook page photos (Amazon S3).
 * - notebooks/{entity_id}/*: a signed-in person's own uploads.
 * - scans/*: pages saved by the scan function, filed by family.
 */
export const storage = defineStorage({
  name: "shagunNotebooks",
  access: (allow) => ({
    "notebooks/{entity_id}/*": [
      allow.entity("identity").to(["read", "write", "delete"]),
    ],
    "scans/*": [allow.resource(scanFunction).to(["read", "write"])],
  }),
});
