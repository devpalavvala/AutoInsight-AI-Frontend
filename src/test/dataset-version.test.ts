import { describe, expect, it } from "vitest";
import { buildChatRequestBody } from "@/lib/api/chat";

describe("dataset versions", () => {
  it("defaults chat requests to raw", () => {
    expect(buildChatRequestBody("How many rows?", {})).toMatchObject({
      question: "How many rows?",
      dataset_version: "raw",
    });
  });

  it("includes an explicitly selected cleaned version in chat requests", () => {
    expect(
      buildChatRequestBody("Summarize", {
        datasetVersion: "cleaned",
        sessionId: "session-1",
        topK: 5,
      }),
    ).toEqual({
      question: "Summarize",
      dataset_version: "cleaned",
      session_id: "session-1",
      top_k: 5,
    });
  });
});
