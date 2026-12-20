import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DetectDocumentTextCommand, TextractClient } from "@aws-sdk/client-textract";
import { env } from "$amplify/env/scan-handler";
import type { Schema } from "../../data/resource";
import { imageAspect } from "./image-size";
import { parsePage, wordsFromBlocks } from "./parse";

const s3 = new S3Client();
const textract = new TextractClient();
const bucket = env.SHAGUN_NOTEBOOKS_BUCKET_NAME;

/** Textract's limit for synchronous calls with raw bytes. */
const MAX_BYTES = 5 * 1024 * 1024;

type ScanResult = Schema["ScanResult"]["type"];

interface ResolverEvent {
  arguments: { familyGroup?: string; imageBase64?: string };
  identity: {
    sub: string;
    groups?: string[] | null;
    claims?: Record<string, unknown>;
  } | null;
}

function callerGroups(identity: NonNullable<ResolverEvent["identity"]>): string[] {
  if (Array.isArray(identity.groups)) return identity.groups;
  const fromClaims = identity.claims?.["cognito:groups"];
  return Array.isArray(fromClaims) ? fromClaims.map(String) : [];
}

/** Textract accepts JPEG and PNG photos; check the file's magic bytes, not a client-supplied type. */
function imageType(bytes: Buffer): { ext: "jpg" | "png"; contentType: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: "png", contentType: "image/png" };
  }
  return null;
}

export const handler = async (event: ResolverEvent): Promise<ScanResult> => {
  const identity = event.identity;
  if (!identity?.sub) throw new Error("Sign in first.");

  const familyGroup = event.arguments.familyGroup ?? "";
  if (!familyGroup.startsWith("fam_") || !callerGroups(identity).includes(familyGroup)) {
    throw new Error("You can only scan pages into your own family's register.");
  }

  const base64 = (event.arguments.imageBase64 ?? "").replace(/^data:[^;]+;base64,/, "");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) throw new Error("The photo was empty. Take it again.");
  if (bytes.length > MAX_BYTES) throw new Error("The photo is too large. Try again with a smaller one.");

  const type = imageType(bytes);
  if (!type) throw new Error("Use a JPEG or PNG photo of the page.");

  const day = new Date().toISOString().slice(0, 10);
  const photoKey = `scans/${familyGroup}/${day}/${randomUUID()}.${type.ext}`;

  const [, textResult] = await Promise.all([
    s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: photoKey,
        Body: bytes,
        ContentType: type.contentType,
        Metadata: { "uploaded-by": identity.sub },
      }),
    ),
    textract.send(new DetectDocumentTextCommand({ Document: { Bytes: bytes } })),
  ]);

  const words = wordsFromBlocks(textResult.Blocks ?? [], imageAspect(bytes));
  const { rows, unmatchedLines } = parsePage(words);

  console.log(
    JSON.stringify({ photoKey, words: words.length, rows: rows.length, unmatched: unmatchedLines.length }),
  );

  return { photoKey, rows, unmatchedLines, wordCount: words.length };
};
