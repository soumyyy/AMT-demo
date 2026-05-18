import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export function handleHealthRequest() {
  return {
    ok: true,
    configured: Boolean(process.env.GEMINI_API_KEY),
    analysisModel: getAnalysisModel(),
    imageModel: getImageModel(),
    deploymentMode: process.env.VERCEL ? "vercel" : "local",
  };
}

export async function handleAnalyzeRequest(body, options = {}) {
  assertApiKey();

  const images = Array.isArray(body?.images) ? body.images : [];
  if (images.length < 1 || images.length > 5) {
    throw new Error("Please upload between 1 and 5 images.");
  }

  const parts = [
    { text: buildAnalysisPrompt(images.length) },
    ...images.flatMap((image, index) => [
      {
        text: `Reference image ${index + 1}: ${image.name || `image-${index + 1}`}`,
      },
      {
        inline_data: {
          mime_type: image.mimeType,
          data: image.data,
        },
      },
    ]),
  ];

  const response = await callGemini({
    model: getAnalysisModel(),
    body: {
      contents: [{ parts }],
    },
  });

  const markdown = extractText(response).trim();
  if (!markdown) {
    throw new Error("Gemini did not return markdown learnings.");
  }

  const timestamp = fileTimestamp();
  const filename = `style-learning-${timestamp}.md`;
  const persisted = options.persistDir
    ? await persistMarkdown(markdown, options.persistDir, filename)
    : [];

  return {
    markdown,
    saved: persisted,
    download: {
      filename,
      mimeType: "text/markdown",
      content: markdown,
    },
  };
}

export async function handleGenerateRequest(body, options = {}) {
  assertApiKey();

  const prompt = String(body?.prompt || "").trim();
  const markdown = String(body?.markdown || "").trim();
  if (!prompt) {
    throw new Error("Prompt is required.");
  }
  if (!markdown) {
    throw new Error("Learning markdown is required.");
  }

  const response = await callGemini({
    model: getImageModel(),
    body: {
      contents: [{ parts: [{ text: buildGenerationPrompt(prompt, markdown) }] }],
    },
  });

  const imagePart = extractImage(response);
  const note = extractText(response).trim();
  if (!imagePart?.data) {
    throw new Error("Gemini did not return an image.");
  }

  const timestamp = fileTimestamp();
  const extension = mimeToExtension(imagePart.mimeType);
  const filename = `generated-demo-${timestamp}.${extension}`;
  const persisted = options.persistDir
    ? await persistImage(imagePart, options.persistDir, filename)
    : null;

  return {
    image: {
      dataUrl: `data:${imagePart.mimeType};base64,${imagePart.data}`,
      saved: persisted,
      filename,
      mimeType: imagePart.mimeType,
    },
    note,
  };
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function buildAnalysisPrompt(imageCount) {
  return [
    `You are analyzing ${imageCount} reference image(s) to learn a reusable visual style and subject pattern.`,
    "Return markdown only.",
    "Write clear sections with these headings:",
    "# Style Learning",
    "## Shared characteristics",
    "## Image-by-image notes",
    "## Reusable generation recipe",
    "## Constraints to preserve",
    "## Things to avoid",
    "Be concrete about subject matter, composition, palette, lighting, materials, line quality, camera angle, depth, mood, texture, rendering style, and recurring motifs.",
    "The final recipe should be directly usable for future image generation.",
  ].join("\n");
}

function buildGenerationPrompt(prompt, markdown) {
  return [
    "Generate one image.",
    "Use the learned characteristics below as the primary style and composition guide.",
    "Preserve the core visual DNA unless the user prompt explicitly asks for a change.",
    "Return an image result.",
    "",
    "Learned characteristics:",
    markdown,
    "",
    "User prompt:",
    prompt,
  ].join("\n");
}

async function persistMarkdown(markdown, persistDir, filename) {
  await mkdir(persistDir, { recursive: true });
  const latestPath = path.join(persistDir, "latest-learning.md");
  const archivePath = path.join(persistDir, filename);
  await writeFile(latestPath, markdown, "utf8");
  await writeFile(archivePath, markdown, "utf8");
  return [
    relativeOutputPath(persistDir, latestPath),
    relativeOutputPath(persistDir, archivePath),
  ];
}

async function persistImage(imagePart, persistDir, filename) {
  await mkdir(persistDir, { recursive: true });
  const imagePath = path.join(persistDir, filename);
  await writeFile(imagePath, Buffer.from(imagePart.data, "base64"));
  return relativeOutputPath(persistDir, imagePath);
}

async function callGemini({ model, body }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify(body),
  });

  const payload = await parseGeminiResponse(response);
  if (!response.ok) {
    throw new Error(
      payload?.error?.message || payload?.error || `Gemini request failed with ${response.status}.`,
    );
  }

  return payload;
}

async function parseGeminiResponse(response) {
  const raw = await response.text();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    return {
      error: `Unexpected Gemini response (${response.status}).`,
      raw,
    };
  }
}

function extractText(payload) {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  const texts = [];
  for (const candidate of candidates) {
    const parts = candidate?.content?.parts || [];
    for (const part of parts) {
      if (typeof part?.text === "string") {
        texts.push(part.text);
      }
    }
  }
  return texts.join("\n\n");
}

function extractImage(payload) {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  for (const candidate of candidates) {
    const parts = candidate?.content?.parts || [];
    for (const part of parts) {
      const inline = part?.inlineData || part?.inline_data;
      if (inline?.data) {
        return {
          data: inline.data,
          mimeType: inline.mimeType || inline.mime_type || "image/png",
        };
      }
    }
  }
  return null;
}

function assertApiKey() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Missing GEMINI_API_KEY.");
  }
}

function getAnalysisModel() {
  return process.env.GEMINI_ANALYSIS_MODEL || "gemini-2.5-flash";
}

function getImageModel() {
  return process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
}

function fileTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function mimeToExtension(mimeType) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function relativeOutputPath(persistDir, filePath) {
  return path.relative(path.dirname(persistDir), filePath);
}
