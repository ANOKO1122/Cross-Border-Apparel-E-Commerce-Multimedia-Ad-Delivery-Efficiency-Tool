# Video OSS Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every generated video upload to the existing OSS-backed media service, return only its durable OSS URL, and preserve the existing generation/advertising order.

**Architecture:** `video-service` will generate each MP4 in its existing transient output directory, upload the generated files sequentially through a new internal `api-gateway` video-upload endpoint, and delete every generated local file in a `finally` cleanup path. The gateway will reuse the deployed `tuchuang-backend` configuration and return the normalized OSS URL. The result object will retain `video_name`, `sequence`, and array order while adding `oss_url`; all batch synchronization and frontend form filling will consume that URL instead of constructing a local download URL.

**Tech Stack:** Flask/Python `requests`, Node.js/Express/Multer/Axios, Docker Compose, Vue 3, Vitest, Python `unittest`.

## Global Constraints

- Reuse the current `tuchuang-backend` route; do not add OSS credentials to `video-service` or frontend variables.
- The MP4 may exist transiently while FFmpeg and the upload are running, but no generated local MP4 may remain after success or upload failure.
- If an OSS upload fails, do not fall back to a local URL or mark the video generation task successful.
- Upload videos sequentially and never sort by upload completion; preserve the existing `results`/`sequence` order through batches and form filling.
- Forward only the originating request's `Authorization`, `Cookie`, and `x-session-id` headers to the authenticated gateway upload endpoint; never log them or persist them in task results.
- Keep `video_name` for display/download filename compatibility, but use `oss_url` as the only returned media URL.
- Keep the existing image upload response contract unchanged.
- Do not modify the user’s existing untracked requirement documents or unrelated working-tree changes.

---

## File Map

- Modify: `api-gateway/server.js`
  - Add a video-sized in-memory multipart limit and a `/api/upload-video` proxy.
  - Factor the existing tuchuang forwarding/response normalization so image behavior remains unchanged.
- Add: `api-gateway/mediaUpload.js`
  - Keep the pure downstream response normalization independently testable.
- Modify: `video-service/app.py`
  - Upload generated MP4s through the gateway, clean generated files in all outcomes, and store OSS metadata in batches.
  - Make legacy download/list endpoints resolve OSS records rather than local files.
- Modify: `video-service/test_generate_ffmpeg.py`
  - Mock persistence in existing generation-order tests and add upload/cleanup/order coverage.
- Modify: `frontend/src/views/VideoGeneration.vue`
  - Fill the advertising form with `oss_url` in the existing result order.
  - Make result and list download actions use the durable URL and remove local-file assumptions.
- Modify: `docker-compose.yml`
  - Inject the internal video upload endpoint into `video-service`.
- Add: `api-gateway/uploadVideo.test.js`
  - Unit-test the media response normalization helper without requiring a running OSS service.
- Add: `video-service/test_video_oss.py`
  - Test upload response validation, sequential result ordering, and local cleanup.

## Task 1: Add a normalized gateway upload path for videos

**Files:**
- Modify: `api-gateway/server.js:2107-2117, 3541-3620`
- Add: `api-gateway/uploadVideo.test.js`

**Interfaces:**
- Consumes: `multipart/form-data` field `file`, optionally forwarded with `type=videos`.
- Produces: `{ success: true, url, key, originalName, mimeType, size }` on success; the same error shape as the current image endpoint on failure.

- [ ] **Step 1: Extract the existing tuchuang forwarding response normalization into a helper**

The helper must accept `(file, mediaType)` and:

1. Read `TUCHUANG_BACKEND_URL`, defaulting to `http://tuchuang-backend:3001`.
2. POST the in-memory file to `${baseUrl}/api/upload?type=${mediaType}` using the existing `FormData`/Axios approach.
3. Reject HTTP errors, `payload.success === false`, or missing `payload.data.url`.
4. Return the normalized fields currently returned by `/api/upload-image`.

The existing `/api/upload-image` route must call the helper with `mediaType = "images"` so its public contract stays unchanged.

- [ ] **Step 2: Add the video route with a 100 MB memory limit**

Define a separate Multer memory-storage instance with `fileSize: 100 * 1024 * 1024`, then add:

```js
app.post('/api/upload-video', uploadVideoMemory.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: '没有上传文件，请使用 form-data 并传入字段 file'
    });
  }

  try {
    return res.json(await forwardMediaUpload(req.file, 'videos'));
  } catch (error) {
    return res.status(error.statusCode || 502).json({
      success: false,
      error: error.message || '视频上传失败'
    });
  }
});
```

The route must never write the uploaded MP4 to gateway disk.

- [ ] **Step 3: Add focused tests for the normalized response contract**

Isolate the pure response-normalization helper in `api-gateway/mediaUpload.js` so `uploadVideo.test.js` can verify:

- a valid downstream `{ success: true, data: { url, key, ... } }` becomes `success/url/key/...`;
- a response without `data.url` is rejected;
- an upstream HTTP failure preserves its status and error message.

- [ ] **Step 4: Run the gateway syntax and focused tests**

Run:

```bash
node --check api-gateway/server.js
node --test api-gateway/uploadVideo.test.js
```

Expected: syntax check succeeds and all focused tests pass.

## Task 2: Upload generated MP4s and remove local output

**Files:**
- Modify: `video-service/app.py:8-24, 143-162, 230-241, 854-994, 2215-2286`
- Modify: `video-service/test_generate_ffmpeg.py`
- Add: `video-service/test_video_oss.py`

**Interfaces:**
- Consumes: a generated file path and filename.
- Produces: a video result preserving `video_name`, `sequence`, and `duration`, plus `oss_url`, `oss_key`, and `size`.

- [ ] **Step 1: Add failing tests for upload validation and cleanup**

Mock `app.requests.post` and use a temporary MP4 file to verify:

```python
response = upload_video_to_oss(path, "first.mp4")
assert response["url"] == "https://cdn.example/videos/first.mp4"
mock_post.assert_called_once()
assert not os.path.exists(path)
```

Add a failure case where the gateway returns HTTP 502 or a JSON payload without `url`; assert the helper raises and the generated local file is still removed by the persistence wrapper.

- [ ] **Step 2: Implement the upload helper using the configurable gateway URL**

Add:

```python
VIDEO_OSS_UPLOAD_URL = os.environ.get(
    "VIDEO_OSS_UPLOAD_URL",
    "http://api-gateway:18083/api/upload-video",
).strip()
VIDEO_OSS_UPLOAD_TIMEOUT = float(
    os.environ.get("VIDEO_OSS_UPLOAD_TIMEOUT", "300")
)

def upload_video_to_oss(filepath, filename):
    with open(filepath, "rb") as video_file:
        response = requests.post(
            VIDEO_OSS_UPLOAD_URL,
            files={"file": (filename, video_file, "video/mp4")},
            timeout=VIDEO_OSS_UPLOAD_TIMEOUT,
        )
    response.raise_for_status()
    payload = response.json()
    if not payload.get("success") or not payload.get("url"):
        raise RuntimeError(payload.get("error") or "OSS 视频上传未返回 URL")
    return payload
```

Import the already-declared `requests` dependency once at module level. Do not add OSS SDK credentials or direct Aliyun client code to this service.

- [ ] **Step 3: Implement sequential persistence with unconditional local cleanup**

Add `persist_generated_videos(videos, output_dir)`:

1. Iterate the existing `videos` list in order.
2. For each `video_name`, upload `output_dir/video_name`.
3. Copy the upload response into `oss_url`, `oss_key`, and `size`.
4. Return the new list in the same order.
5. In `finally`, remove every generated `video_name` path that exists, including files not reached because a later upload failed.

The wrapper must raise on any upload failure so the existing `generate_videos` exception handling returns `success: false`; it must not return a local `download_url`.

- [ ] **Step 4: Integrate persistence after both existing generation modes**

After the current rotation/non-rotation branches finish building `results`, replace the local-only result return with:

```python
if results:
    results = persist_generated_videos(results, self.user_folders["output"])
    self.clear_user_upload_folders()
return {"success": True, "videos": results}
```

Do not change how either branch constructs `sequence` or appends results. This makes upload order exactly match the current generated result order.

- [ ] **Step 5: Update batch records and synchronization**

Change `_build_video_record` to omit the local `filepath` and local `url_for` fallback. Store:

```python
{
    "filename": filename,
    "oss_url": video_info["oss_url"],
    "download_url": video_info["oss_url"],  # compatibility alias, still durable
    "oss_key": video_info.get("oss_key"),
    "size": video_info.get("size"),
    "duration": video_info.get("duration"),
    "sequence": video_info.get("sequence", []),
}
```

Change `_sync_batch_to_ad_draft` to build `video_links` from `oss_url` in batch order.

- [ ] **Step 6: Make legacy service endpoints resolve OSS metadata**

Update `/api/videos` to flatten the current user’s in-memory batches and return each record’s `filename`, `oss_url`, `size`, and creation timestamp. Update `/api/download/<filename>` to find the matching batch record and redirect to its `oss_url`; it must not read `output/`.

The local delete endpoint must no longer claim to delete a durable OSS object. Return a clear `410` response, and remove its UI action in Task 3. Existing clear-state behavior may reset in-memory batch state but must not imply that OSS objects were deleted.

- [ ] **Step 7: Update existing Python generation tests**

Patch `persist_generated_videos` in tests that use mocked FFmpeg output so they continue to exercise the existing sequence assertions without requiring real MP4 files. Add assertions that the persistence call receives results in:

```text
one, two, three, four
```

order for non-rotation generation and the existing group order for rotation generation.

- [ ] **Step 8: Run Python focused tests**

Run:

```bash
python -m unittest video-service/test_video_oss.py video-service/test_generate_ffmpeg.py
python -m py_compile video-service/app.py
```

Expected: all tests pass and compilation succeeds.

## Task 3: Preserve frontend URL and ordering behavior

**Files:**
- Modify: `frontend/src/views/VideoGeneration.vue:2609-2625, 2662-2899`

**Interfaces:**
- Consumes: `result.videos[]` entries with `video_name`, `sequence`, `duration`, and required `oss_url`.
- Produces: newline-separated OSS URLs in the same order as `result.videos[]`, stored in `商品图片链接`.

- [ ] **Step 1: Add a strict ordered URL projection**

In the existing success branch, map `result.videos` without sorting:

```js
const videoLinks = result.videos.map((video) => {
    if (!video.oss_url) {
        throw new Error(`视频 ${video.video_name || ''} 缺少 OSS 链接`);
    }
    return video.oss_url;
}).join('\n');
```

Keep `adStore.updateFormData`, carousel mode, `syncSource`, and the existing result array unchanged. This preserves the old fill-table ordering while eliminating local URL construction.

- [ ] **Step 2: Use OSS URLs for result-modal downloads**

Change `showResultModal` and `downloadVideo` to accept the result object’s durable URL. Keep `video_name` as the browser download filename, but set the anchor `href` to `video.oss_url`. `downloadAllVideos` must carry `oss_url` through its mapped records and use each URL in the same array order.

- [ ] **Step 3: Remove local-file assumptions from the generated-video list**

Render `oss_url` records returned by `/api/videos`, use the durable URL for download, and remove the local delete button. Do not call `/api/video-generation/api/download/<filename>` as the primary link; the backend redirect remains only as compatibility behavior.

- [ ] **Step 4: Run frontend validation**

Run:

```bash
npm --prefix frontend test -- --run
npm --prefix frontend run build
```

Expected: Vitest passes and the production build succeeds.

## Task 4: Wire the internal upload endpoint and document runtime configuration

**Files:**
- Modify: `docker-compose.yml:57-71`
- Modify: `README.md:43-56`

- [ ] **Step 1: Configure the video service to call the gateway**

Add under `video-service.environment`:

```yaml
VIDEO_OSS_UPLOAD_URL: http://api-gateway:18083/api/upload-video
VIDEO_OSS_UPLOAD_TIMEOUT: "300"
```

This contains no secret and uses the Compose service DNS name.

- [ ] **Step 2: Keep startup ordering safe**

Do not add a Compose `depends_on` cycle. The existing gateway already starts with the video service; the upload call happens only after a generation request, so service startup can remain independent.

- [ ] **Step 3: Update the runtime notes**

Document that the video service requires the gateway video-upload endpoint, that `VIDEO_OSS_UPLOAD_URL` is configurable for non-Compose deployments, and that generated MP4s are transient during upload only. Do not add credential values to tracked files.

- [ ] **Step 4: Run repository-level verification**

Run:

```bash
node --check api-gateway/server.js
python -m unittest video-service/test_video_oss.py video-service/test_generate_ffmpeg.py
npm --prefix frontend test -- --run
npm --prefix frontend run build
git diff --check
```

Expected: all commands succeed; the diff contains no whitespace errors; no local video URL is constructed in the success path.

## Self-Review Checklist

- [ ] Video upload uses the current tuchuang-backed gateway and has no frontend/worker OSS credentials.
- [ ] Image upload behavior and its 10 MB limit remain unchanged.
- [ ] Video upload allows up to 100 MB and uses memory only in the gateway.
- [ ] Every generated output path is removed after success and after upload failure.
- [ ] `sequence`, result array order, batch order, and newline form-link order are unchanged.
- [ ] `oss_url` is required before a task can be reported successful.
- [ ] Local download/list/delete code no longer treats a deleted MP4 as durable storage.
