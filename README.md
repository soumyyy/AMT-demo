# llm2

Minimal Gemini image-learning app.

## What it does

1. Upload 1 to 5 reference images.
2. Gemini analyzes them and creates markdown learnings.
3. Add a new prompt.
4. Gemini generates a new image using the saved learnings plus your prompt.
5. On hosted demos, download the `.md` and generated image directly to your device.

## Setup

1. Copy `.env.example` to `.env`.
2. Set `GEMINI_API_KEY`.
3. Run:

```bash
npm run dev
```

4. Open `http://localhost:3001`.

## Vercel deploy

1. Import the `llm2` folder as a Vercel project.
2. Add `GEMINI_API_KEY` in Vercel project environment variables.
3. Optional:

- `GEMINI_ANALYSIS_MODEL=gemini-2.5-flash`
- `GEMINI_IMAGE_MODEL=gemini-2.5-flash-image`

The app uses Vercel serverless functions from `api/` and serves the UI from `public/`.

## Local output files

- `outputs/latest-learning.md`
- `outputs/style-learning-<timestamp>.md`
- `outputs/generated-demo-<timestamp>.png`

# AMT-demo
