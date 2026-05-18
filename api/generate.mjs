import { handleGenerateRequest, readJsonBody } from "../src/api-core.mjs";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await handleGenerateRequest(body);
    res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = isClientError(message) ? 400 : 500;
    res.status(status).json({ error: message });
  }
}

function isClientError(message) {
  return (
    message.includes("Prompt is required.") ||
    message.includes("Learning markdown is required.") ||
    message.includes("Missing GEMINI_API_KEY")
  );
}
