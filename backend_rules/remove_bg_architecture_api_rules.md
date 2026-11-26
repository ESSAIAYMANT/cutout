# Remove.bg API & Web Application Ruleset

> **⚠️ CRITICAL SYSTEM NOTICE (Deprecation & Migration):**
> Per official documentation, **remove.bg's standalone website and self-service API will shut down on December 1, 2026 at 9:00 AM CET**, migrating to **Canva / Leonardo.Ai**.
> - Existing pay-as-you-go credits expire at that exact timestamp.
> - If building a long-term production app, abstract your backend provider interface so you can easily swap `https://api.remove.bg/v1.0/removebg` to Leonardo.Ai or a drop-in compatible API without rewriting your frontend.

---

## 1. Documentation Reference Map (`#` Section Labels)

Every rule in this document corresponds directly to the sections on `https://www.remove.bg/api`:

1. **`#leonardo-api-migration`** — Transition to Leonardo.Ai (Canva ecosystem), adding upscaling, scene generation, and image-to-video blueprints.
2. **`#remove-background`** — Core single-call HTTP endpoint (`POST /v1.0/removebg`).
3. **`#easy-to-integrate`** — Input flexibility (binary upload, Base64, or public URL), output formats (binary stream or JSON), up to 50 MP resolution, and foreground requirement (people, products, animals, cars, graphics).
4. **`#get-started`** — Authentication via `X-Api-Key` header; free tier provides 50 API calls/month (preview resolution).
5. **`#sample-code`** — Standard `multipart/form-data` or `application/json` POST implementations.
6. **`#libraries-tools`** — Official CLI/Ruby SDKs and community wrappers (Node.js, Python, PHP).
7. **`#output-formats`** — Rules governing `png` (max 10 MP), `jpg` (max 50 MP, no alpha), `webp` (max 50 MP, alpha), and `zip` (max 50 MP, fastest transfer).
8. **`#how-to-use-the-zip-format`** — Extracting `color.jpg` + `alpha.png` and compositing them client/server-side (`convert color.jpg alpha.png -compose CopyOpacity -composite no-bg.png`).
9. **`#oauth-2-0`** — OAuth authentication flow for third-party integrations acting on behalf of remove.bg users.
10. **`#api-reference`** — Full parameter constraints, response headers, and HTTP error codes.
11. **`#rate-limit`** — 500 images per minute per API key; inspect `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`.
12. **`#exponential-backoff`** — Mandatory retry strategy when receiving HTTP `429 Too Many Requests` (respecting the `Retry-After` header).
13. **`#api-changelog`** — Versioning (`v1.0`) and parameter deprecations.

---

## 2. How Remove.bg Works (Core Mechanics & Parameters)

### Endpoints
* **Process Image:** `POST https://api.remove.bg/v1.0/removebg`
* **Check Account Credits:** `GET https://api.remove.bg/v1.0/account`

### Input Rules (Mutually Exclusive)
You must send **exactly one** image source per request:
* `image_file`: Binary file upload (`multipart/form-data`), max **12 MB** (up to 22 MB on newer endpoints), JPG/PNG/WebP.
* `image_file_b64`: Base64-encoded string.
* `image_url`: Publicly accessible HTTP/HTTPS URL.

### Key Processing Parameters
| Parameter | Allowed Values | Behavior & Rules |
| :--- | :--- | :--- |
| `size` | `preview` (default), `full`, `auto`, `medium`, `hd`, `4k` | `preview` = up to 0.25 MP (0.25 credits). `full` = original up to 25–50 MP (1 credit). `auto` = highest resolution allowed by credit balance. |
| `format` | `auto` (default), `png`, `jpg`, `webp`, `zip` | `png` is **strictly capped at 10 Megapixels**. Above 10 MP with transparency, you **must** use `webp` or `zip`. |
| `type` | `auto` (default), `person`, `product`, `animal`, `car`, `graphic` | Hints the AI segmentation model for specialized edges (e.g., hair vs. car windows). |
| `type_level` | `none`, `1` (default), `2` | Controls granularity of `X-Type` response header classification. |
| `channels` | `rgba` (default), `alpha` | `rgba` includes edge color-decontamination (prevents background color bleed). `alpha` returns raw grayscale mask only. |
| `roi` | `"x1 y1 x2 y2"` (px or %) | Region of Interest. Everything outside this box is treated as background and erased. |
| `crop` | `false` (default), `true` | Trims transparent empty space around the cutout. Does not reduce credit cost. |
| `crop_margin` | `"0"` (default), px or % | Padding around cropped subject (only active when `crop=true`, max 50% or 500px). |
| `scale` | `"original"` (default), `"10%"` to `"100%"` | Scales the subject relative to the output canvas size. |
| `position` | `"original"`, `"center"`, or `"x% y%"` | Positions subject on canvas. |
| `bg_color` | Hex (`ff0000`, `81d4fa77`) or name (`green`) | Fills background with solid/semi-transparent color. Cannot be combined with `bg_image_url`. |
| `bg_image_url` | Public URL | Centers and scales a new background image behind the cutout. |
| `add_shadow` | `false` (default), `true` | Generates realistic drop shadows (primarily tuned for cars/products). |
| `semitransparency`| `true` (default), `false` | Preserves translucent materials like car windows or glass. |

---

## 3. Strict Prohibitions ("What Should NOT Happen")

1. **NEVER Expose the API Key in Frontend Code:**
   * Do not call `https://api.remove.bg` directly from browser JavaScript (`fetch`/`axios`). Your `X-Api-Key` will be stolen from the Network tab and drained. Always proxy through your own backend.
2. **NEVER Request `format=png` for Images Over 10 Megapixels:**
   * The API will reject or fail high-res PNGs above 10 MP. Your backend must check image dimensions first and switch to `webp` or `zip` if `width * height > 10,000,000`.
3. **NEVER Poll `GET /v1.0/account` After Every Image:**
   * Account balance updates have a propagation delay of several seconds. Instead, read the `X-Credits-Charged` header from every `POST /v1.0/removebg` response to track usage in real time.
4. **NEVER Send Multiple Image Sources Simultaneously:**
   * Sending both `image_file` and `image_url` in the same payload triggers an HTTP `400` error.
5. **NEVER Hammer the API on HTTP `429` Errors:**
   * Exceeding 500 images/minute triggers `429 Too Many Requests`. Ignoring `Retry-After` or retrying in a tight loop will result in extended throttling.
6. **NEVER Send Images Without a Clear Foreground:**
   * Sending pure landscapes, abstract textures, or empty rooms triggers HTTP `400` (`could_not_identify_foreground`)—though note that rejected requests do **not** deduct credits.
7. **NEVER Mix `bg_color` and `bg_image_url`:**
   * Both parameters cannot be populated in the same API call.

---

## 4. End-to-End Application Blueprint (Frontend vs. Backend)

### A. What the User Sees (Frontend Experience)
1. **Upload Stage:**
   * Clean single-page workspace with a prominent **Drag & Drop Zone**, a file picker button (`JPG`, `PNG`, `WebP` up to 12 MB), a **Paste URL** input field, and 3–4 clickable **Sample Images** (portrait, product, car, animal) for zero-friction testing.
   * Instant client-side validation: if a user drops a `.pdf` or a `25 MB` file, show an immediate friendly toast notification before uploading.
2. **Processing Stage:**
   * Display the original image blurred slightly with an animated scanning beam or progress indicator (`"Isolating subject..."`).
   * Disable upload triggers while processing to prevent duplicate submissions.
3. **Interactive Editor & Comparison Stage:**
   * **Transparency Grid:** Render the cutout over a classic light/dark checkerboard canvas so transparent edges are clearly visible.
   * **Before / After Slider:** A draggable vertical split-line allowing the user to swipe between the original photo and the transparent cutout.
   * **Basic One-Page Toolbar:**
     * *Background Switcher:* Transparent (default), Solid Color Swatches + Custom Color Picker, Preset Studio Backgrounds, and Background Blur toggle (applied via HTML5 Canvas).
     * *Subject Adjustments:* Auto-Crop toggle, Margin slider, and Scale/Center controls.
     * *Resolution Toggle:* `Preview (Free/Fast)` vs. `HD Full Resolution`.
4. **Export & Error States:**
   * **Download Button:** One-click download in `PNG` (transparent) or `JPG` (when a solid background color is selected).
   * **User-Friendly Error Banners:** Translate technical API errors into plain English (e.g., *"We couldn't find a clear main subject in this photo. Try a photo with a person, product, or object."*).

### B. What Happens in the Background (Backend Pipeline)
1. **Request Ingestion & Validation (`/api/remove-bg`):**
   * Receive the image upload or URL from the frontend.
   * Enforce rate limiting per user IP to protect your server and API quota.
   * Inspect image binary magic bytes (verify real JPG/PNG/WebP) and check pixel dimensions (`width * height`).
2. **Smart Parameter Routing:**
   * Automatically set `format=png` for images $\le 10\text{ MP}$, or `format=zip` / `format=webp` for images $> 10\text{ MP}$.
   * Inject your secret `process.env.REMOVE_BG_API_KEY` into the `X-Api-Key` header.
3. **Upstream Execution & Resilience:**
   * Forward the `multipart/form-data` stream to `POST https://api.remove.bg/v1.0/removebg`.
   * **Exponential Backoff Handler:** If upstream returns `429`, read the `Retry-After` header, pause execution asynchronously, and retry with jitter (`1s -> 2s -> 4s`).
4. **ZIP Composition (If High-Res ZIP Used):**
   * If `format=zip` was requested for speed/high-res, unzip `color.jpg` and `alpha.png` in memory (using Sharp or ImageMagick) and composite them into a single transparent PNG/WebP buffer before returning to the frontend.
5. **Telemetry & Response Streaming:**
   * Read response headers (`X-Credits-Charged`, `X-Width`, `X-Height`, `X-Type`, `X-Foreground-Top/Left/Width/Height`) and log credit usage to your database.
   * Stream the final image binary back to the browser with proper `Content-Type` headers, cleaning up any temporary buffers immediately.

---

## 5. HTTP Error Handling Matrix

| HTTP Status | API Error Code | Backend Action | Frontend User Message |
| :--- | :--- | :--- | :--- |
| `400` | `invalid_parameters` / `unknown_foreground` | Do not retry. Log payload. | *"We couldn't detect a foreground subject. Please try another image."* |
| `402` | `insufficient_credits` | Trigger admin alert; do not retry. | *"Service temporarily at capacity. Please try again later."* |
| `403` | `auth_failed` / `invalid_api_key` | Alert devops immediately (broken key). | *"Configuration error on our end. We're fixing it!"* |
| `429` | `rate_limit_exceeded` | Trigger **Exponential Backoff** using `Retry-After` header. | *"High traffic right now—finishing your image in a few seconds..."* |
| `500` / `502` | Upstream failure | Retry once after 2 seconds; no credits were charged. | *"Something went wrong processing your photo. Please try again."* |