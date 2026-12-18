import { defineFunction } from "@aws-amplify/backend";

/**
 * Reads a photographed notebook page: stores it in S3, runs Amazon Textract,
 * and returns the rows it could match for the person to review.
 * Grouped with storage because it writes to the notebooks bucket.
 */
export const scanFunction = defineFunction({
  name: "scan-handler",
  entry: "./handler.ts",
  timeoutSeconds: 30,
  memoryMB: 512,
  resourceGroupName: "storage",
});
