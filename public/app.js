const imageInput = document.querySelector("#imageInput");
const previewGrid = document.querySelector("#previewGrid");
const loadDemoBtn = document.querySelector("#loadDemoBtn");
const presetCard = document.querySelector("#presetCard");
const presetKicker = document.querySelector("#presetKicker");
const presetTitle = document.querySelector("#presetTitle");
const presetMeta = document.querySelector("#presetMeta");
const analyzeBtn = document.querySelector("#analyzeBtn");
const analyzeStatus = document.querySelector("#analyzeStatus");
const analyzeError = document.querySelector("#analyzeError");
const markdownPanel = document.querySelector("#markdownPanel");
const markdownOutput = document.querySelector("#markdownOutput");
const savedPaths = document.querySelector("#savedPaths");
const downloadMarkdownBtn = document.querySelector("#downloadMarkdownBtn");
const copyMarkdownBtn = document.querySelector("#copyMarkdownBtn");
const promptInput = document.querySelector("#promptInput");
const generateBtn = document.querySelector("#generateBtn");
const generateStatus = document.querySelector("#generateStatus");
const generateError = document.querySelector("#generateError");
const resultCard = document.querySelector("#resultCard");
const resultImage = document.querySelector("#resultImage");
const resultMeta = document.querySelector("#resultMeta");
const resultNote = document.querySelector("#resultNote");
const downloadImageBtn = document.querySelector("#downloadImageBtn");
const healthBadge = document.querySelector("#healthBadge");

const STORAGE_KEYS = {
  markdown: "llm2_markdown",
  prompt: "llm2_prompt",
};

const DEMO_IMAGES = [
  { name: "demo-1.jpeg", url: "/demo-images/demo-1.jpeg" },
  { name: "demo-2.jpeg", url: "/demo-images/demo-2.jpeg" },
  { name: "demo-3.jpeg", url: "/demo-images/demo-3.jpeg" },
  { name: "demo-4.jpeg", url: "/demo-images/demo-4.jpeg" },
  { name: "demo-5.jpeg", url: "/demo-images/demo-5.jpeg" },
];

let selectedFiles = [];
let currentMarkdownDownload = null;
let currentImageDownload = null;

imageInput.addEventListener("change", () => {
  clearError(analyzeError);
  selectedFiles = Array.from(imageInput.files || []).slice(0, 5);
  renderPreviews();
  markdownPanel.open = true;
  syncSelectionState(
    (imageInput.files || []).length > 5
      ? "Only the first 5 uploaded images will be used."
      : selectedFiles.length
        ? `${selectedFiles.length} uploaded image(s) ready for style learning.`
        : "",
  );
});

loadDemoBtn.addEventListener("click", async () => {
  await loadBundledDemoImages();
});

presetCard.addEventListener("click", async () => {
  await loadBundledDemoImages();
});

analyzeBtn.addEventListener("click", async () => {
  clearError(analyzeError);

  if (selectedFiles.length < 1 || selectedFiles.length > 5) {
    showError(analyzeError, "Please select between 1 and 5 images.");
    return;
  }

  analyzeBtn.disabled = true;
  generateBtn.disabled = true;
  analyzeStatus.textContent = "Analyzing images with Gemini and writing markdown...";

  try {
    const images = await Promise.all(selectedFiles.map(fileToPayload));
    const response = await postJson("/api/analyze", { images });

    markdownOutput.value = response.markdown || "";
    markdownPanel.open = true;
    currentMarkdownDownload = response.download || null;
    updateMarkdownActions();
    persistDrafts();

    const saved = Array.isArray(response.saved) ? response.saved : [];
    savedPaths.textContent = saved.length
      ? saved.join(" | ")
      : "Markdown ready for download on this device.";
    analyzeStatus.textContent = "Learning complete.";
    generateBtn.disabled = !markdownOutput.value.trim();
  } catch (error) {
    analyzeStatus.textContent = "";
    showError(analyzeError, formatError(error));
  } finally {
    analyzeBtn.disabled = selectedFiles.length < 1 || selectedFiles.length > 5;
  }
});

generateBtn.addEventListener("click", async () => {
  clearError(generateError);
  const prompt = promptInput.value.trim();
  const markdown = markdownOutput.value.trim();

  if (!prompt || !markdown) {
    showError(generateError, "Both the learned markdown and prompt are required.");
    return;
  }

  generateBtn.disabled = true;
  generateStatus.textContent = "Generating a new image with Gemini...";
  resultCard.classList.add("hidden");

  try {
    const response = await postJson("/api/generate", { prompt, markdown });
    resultImage.src = response.image.dataUrl;
    currentImageDownload = {
      dataUrl: response.image.dataUrl,
      filename: response.image.filename || "generated-demo.png",
    };
    updateImageActions();
    resultMeta.textContent =
      response.image.saved || "Image ready for download on this device.";
    resultNote.textContent = response.note || "";
    resultCard.classList.remove("hidden");
    generateStatus.textContent = "Image generated.";
  } catch (error) {
    generateStatus.textContent = "";
    showError(generateError, formatError(error));
  } finally {
    generateBtn.disabled = false;
  }
});

markdownOutput.addEventListener("input", () => {
  clearError(generateError);
  generateBtn.disabled = !markdownOutput.value.trim();
  persistDrafts();
  updateMarkdownActions();
});

promptInput.addEventListener("input", persistDrafts);

downloadMarkdownBtn.addEventListener("click", () => {
  const markdown = markdownOutput.value.trim();
  if (!markdown) {
    return;
  }

  const download = currentMarkdownDownload || {
    filename: "style-learning.md",
    mimeType: "text/markdown",
    content: markdown,
  };

  downloadTextFile(download.filename, download.content, download.mimeType);
});

copyMarkdownBtn.addEventListener("click", async () => {
  const markdown = markdownOutput.value.trim();
  if (!markdown) {
    return;
  }

  try {
    await navigator.clipboard.writeText(markdown);
    savedPaths.textContent = "Markdown copied to clipboard.";
  } catch {
    savedPaths.textContent = "Clipboard copy failed. Use Download .md instead.";
  }
});

downloadImageBtn.addEventListener("click", () => {
  if (!currentImageDownload?.dataUrl) {
    return;
  }

  downloadDataUrl(currentImageDownload.filename, currentImageDownload.dataUrl);
});

init();

async function init() {
  restoreDrafts();
  updateMarkdownActions();
  updateImageActions();
  await loadBundledDemoImages({ silent: true });

  try {
    const health = await fetch("/api/health").then((res) => res.json());
    if (health.configured) {
      const mode = health.deploymentMode === "vercel" ? "Hosted" : "Local";
      healthBadge.textContent = `${mode} | ${health.analysisModel} + ${health.imageModel}`;
    } else {
      healthBadge.textContent = "Missing GEMINI_API_KEY";
    }
  } catch {
    healthBadge.textContent = "Server unavailable";
  }
}

function renderPreviews() {
  previewGrid.innerHTML = "";

  for (const file of selectedFiles) {
    const tile = document.createElement("div");
    tile.className = "thumb-chip";

    const img = document.createElement("img");
    img.src = URL.createObjectURL(file);
    img.alt = file.name;
    tile.append(img);
    previewGrid.append(tile);
  }
}

async function loadBundledDemoImages(options = {}) {
  clearError(analyzeError);
  loadDemoBtn.disabled = true;
  analyzeBtn.disabled = true;
  analyzeStatus.textContent = options.silent
    ? "Loading bundled demo images..."
    : "Loading bundled demo images...";

  try {
    selectedFiles = await Promise.all(DEMO_IMAGES.map(fetchDemoImageAsFile));
    imageInput.value = "";
    renderPreviews();
    markdownPanel.open = true;
    syncSelectionState(`${selectedFiles.length} bundled demo image(s) loaded and ready.`);
  } catch (error) {
    selectedFiles = [];
    renderPreviews();
    syncSelectionState("");
    showError(
      analyzeError,
      `Failed to load bundled demo images. ${formatError(error)}`,
    );
  } finally {
    loadDemoBtn.disabled = false;
  }
}

async function fetchDemoImageAsFile(image) {
  const response = await fetch(image.url);
  if (!response.ok) {
    throw new Error(`Could not load ${image.name}.`);
  }

  const blob = await response.blob();
  const type = blob.type || "image/jpeg";
  return new File([blob], image.name, { type });
}

async function fileToPayload(file) {
  const dataUrl = await readAsDataUrl(file);
  const [, base64] = dataUrl.split(",", 2);

  return {
    name: file.name,
    mimeType: file.type || "image/png",
    data: base64,
  };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload = await parseResponse(response);

  if (!response.ok) {
    throw new Error(extractErrorMessage(payload) || "Request failed.");
  }

  return payload;
}

async function parseResponse(response) {
  const text = await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return {
      error: `Unexpected server response (${response.status}): ${text.slice(0, 400)}`,
    };
  }
}

function extractErrorMessage(payload) {
  if (!payload) {
    return "";
  }

  if (typeof payload === "string") {
    return payload;
  }

  if (typeof payload.error === "string") {
    return payload.error;
  }

  if (typeof payload.message === "string") {
    return payload.message;
  }

  if (typeof payload.error?.message === "string") {
    return payload.error.message;
  }

  return "";
}

function showError(node, message) {
  node.textContent = message;
  node.classList.remove("hidden");
}

function clearError(node) {
  node.textContent = "";
  node.classList.add("hidden");
}

function formatError(error) {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error || "Request failed.");
}

function syncSelectionState(statusMessage) {
  analyzeBtn.disabled = selectedFiles.length < 1 || selectedFiles.length > 5;
  generateBtn.disabled = !markdownOutput.value.trim();
  analyzeStatus.textContent = statusMessage;

  if (selectedFiles.length > 0 && selectedFiles[0]?.name?.startsWith("demo-")) {
    presetKicker.textContent = "Preset";
    presetTitle.textContent = "H&M";
    presetMeta.textContent = `${selectedFiles.length} bundled references`;
    loadDemoBtn.textContent = "H&M preset";
  } else if (selectedFiles.length > 0) {
    presetKicker.textContent = "Custom";
    presetTitle.textContent =
      selectedFiles.length === 1 ? selectedFiles[0].name : "Your images";
    presetMeta.textContent = `${selectedFiles.length} custom reference image(s)`;
    loadDemoBtn.textContent = "Reload H&M preset";
  } else {
    presetKicker.textContent = "Preset";
    presetTitle.textContent = "H&M";
    presetMeta.textContent = "No references selected";
    loadDemoBtn.textContent = "H&M preset";
  }
}

function restoreDrafts() {
  markdownOutput.value = localStorage.getItem(STORAGE_KEYS.markdown) || "";
  promptInput.value = localStorage.getItem(STORAGE_KEYS.prompt) || "";
  generateBtn.disabled = !markdownOutput.value.trim();
}

function persistDrafts() {
  localStorage.setItem(STORAGE_KEYS.markdown, markdownOutput.value);
  localStorage.setItem(STORAGE_KEYS.prompt, promptInput.value);
}

function updateMarkdownActions() {
  const hasMarkdown = Boolean(markdownOutput.value.trim());
  downloadMarkdownBtn.disabled = !hasMarkdown;
  copyMarkdownBtn.disabled = !hasMarkdown;
}

function updateImageActions() {
  downloadImageBtn.disabled = !currentImageDownload?.dataUrl;
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  triggerDownload(filename, url);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function downloadDataUrl(filename, dataUrl) {
  triggerDownload(filename, dataUrl);
}

function triggerDownload(filename, href) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}
