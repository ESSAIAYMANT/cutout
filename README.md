# Cutout — background remover

A single-page app that removes image backgrounds. React + Vite + Tailwind CSS v4 on the
front, FastAPI on the back, [remove.bg](https://www.remove.bg/api) as the cutout provider.
UI components come from [beUI](https://beui.dev) via the shadcn registry.

> [!WARNING]
> remove.bg's self-service API shuts down on **1 December 2026, 09:00 CET** (moving to
> Canva / Leonardo.Ai). The provider lives behind one interface in
> `backend/app/providers.py`, so you can swap it without touching the route or the UI.

## Features

- Drag-and-drop, file picker, or paste (Ctrl+V) upload
- Client-side format (magic bytes) and size checks, with toasts for errors
- Upload progress, then a scanning progress state while the subject is isolated; you can cancel
- Before/after comparison slider (beUI `before-after-slider`)
- Light checkerboard preview so transparent edges are easy to see
- Background: transparent, white, black, presets, or a custom color (beUI `color-picker`)
- Blur the original background, with adjustable strength
- Zoom (wheel or buttons) and pan (drag; hold Space while comparing)
- One-click download as PNG or WebP, flattened with whatever background you chose
- Clear error states for unsupported files, oversized files, no subject found, rate limits and network failures

## Project structure

```
my-react-app/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py        # env settings (.env)
│   │   ├── main.py          # FastAPI app, CORS, POST /api/remove-bg, GET /api/health
│   │   ├── providers.py     # remove.bg client: retries/backoff, >10 MP ZIP compositing
│   │   ├── rate_limit.py    # per-IP sliding-window limiter
│   │   └── validation.py    # magic-byte + decode checks, size and megapixel limits
│   ├── .env                 # your secrets (git-ignored)
│   ├── .env.example
│   └── requirements.txt
├── backend_rules/
│   └── remove_bg_architecture_api_rules.md
├── src/
│   ├── components/
│   │   ├── app/             # app-specific UI
│   │   │   ├── drop-zone.jsx
│   │   │   ├── processing-overlay.jsx
│   │   │   ├── stage.jsx    # canvas: compare slider, zoom/pan, background layers
│   │   │   └── tool-panel.jsx
│   │   ├── motion/          # beUI components (installed with shadcn)
│   │   └── agents/          # beUI loading states
│   ├── hooks/use-zoom-pan.js
│   ├── lib/
│   │   ├── api.js           # XHR upload with progress → /api/remove-bg
│   │   ├── compose.js       # canvas export (PNG/WebP) incl. color/blur backgrounds
│   │   ├── validate-file.js # client-side checks
│   │   └── …                # beUI helpers (ease, utils, sounds, hooks)
│   ├── App.jsx
│   ├── index.css            # Tailwind + theme tokens
│   └── main.jsx
├── components.json          # shadcn config with the @beui registry
├── index.html
├── jsconfig.json            # "@/…" path alias
├── package.json
└── vite.config.js           # Tailwind plugin, alias, /api proxy → :8000
```

## Requirements

- Node.js 20+ (tested on 24)
- Python 3.10+ (tested on 3.14)
- A remove.bg API key

## Setup

### 1. Backend (FastAPI, port 8000)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # macOS/Linux: cp .env.example .env
# edit .env and set REMOVE_BG_API_KEY
uvicorn app.main:app --reload --port 8000
```

Check it: http://127.0.0.1:8000/api/health. Interactive docs: http://127.0.0.1:8000/docs.

### 2. Frontend (Vite, port 5173)

In a second terminal, from the project root:

```powershell
npm install
npm run dev
```

Open http://localhost:5173. In dev, Vite proxies `/api/*` to `http://127.0.0.1:8000`.
To call a backend on another host instead, set `VITE_API_BASE=https://your-api.example.com`
in a `.env` file at the project root and add that frontend origin to `CORS_ORIGINS`.

### Production build

```powershell
npm run build      # outputs dist/
npm run preview
```

## Backend configuration (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `REMOVE_BG_API_KEY` | — | remove.bg key. Server-side only; never shipped to the browser. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed origins. |
| `MAX_UPLOAD_MB` | `12` | Upload ceiling (remove.bg's `image_file` limit). |
| `REMOVE_BG_SIZE` | `auto` | Default output size: `preview`, `full` or `auto`. |
| `RATE_LIMIT_PER_MINUTE` | `20` | Per-IP limit on `/api/remove-bg`. |

## API

### `POST /api/remove-bg`

`multipart/form-data`

| Field | Required | Notes |
| --- | --- | --- |
| `image_file` | yes | JPG, PNG or WebP, ≤ 12 MB, ≤ 50 MP |
| `size` | no | `auto` (default), `preview`, `full` |

**200** → `image/png` (transparent). Telemetry headers are passed through and exposed to
the browser: `X-Credits-Charged`, `X-Width`, `X-Height`, `X-Type`, `X-Foreground-*`.

Errors return `{"error": {"code": "...", "message": "..."}}`:

| Status | Code | When |
| --- | --- | --- |
| 400 | `empty_file`, `corrupt_image`, `invalid_size` | Bad input |
| 413 | `file_too_large`, `image_too_large` | Over 12 MB or 50 MP |
| 415 | `unsupported_format` | Magic bytes aren't JPG/PNG/WebP |
| 422 | `unknown_foreground` … | remove.bg found no subject |
| 429 | `rate_limited` / `rate_limit_exceeded` | Local or upstream limit (after backoff) |
| 502/504 | `upstream_*` | remove.bg failed or timed out (after one retry) |
| 503 | `insufficient_credits`, `auth_failed`, `missing_api_key` | Account/config problem |

### How it follows `backend_rules`

- The key is only read from the server's environment and sent as `X-Api-Key`.
- File type is decided by magic bytes plus a real Pillow decode — not the extension or `Content-Type`.
- Exactly one image source (`image_file`) per upstream request.
- Images ≤ 10 MP request `format=png`; larger ones request `format=zip`, and `color.jpg` +
  `alpha.png` are composited into one transparent PNG in memory.
- `429` → exponential backoff with jitter (1s → 2s → 4s), honouring `Retry-After`.
  `5xx` → one retry after 2 s. `400/402/403` are never retried.
- Credits are tracked from `X-Credits-Charged` on each response; `/account` is never polled.
- All upstream I/O is async (`httpx.AsyncClient`); image work runs in a thread (`asyncio.to_thread`).

## Security note

`backend/.env` holds the real key and is git-ignored. If this key has ever been shared in
plain text (chat, email, a commit), rotate it from your remove.bg dashboard.
"# cutout" 
