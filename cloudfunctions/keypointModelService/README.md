# keypointModelService

This cloud function is an HTTP model bridge for skating keypoint analysis.

## Deploy

1. In WeChat DevTools, open `cloudfunctions/keypointModelService`.
2. Right click the folder and choose:
   - Upload and Deploy: Install dependencies in cloud
3. Open cloud console and set HTTP path for this function.
4. Copy the full HTTPS URL and put it into:
   - `KEYPOINT_REAL_ENDPOINT` of `keypointInfer`

## Environment Variables

- `UPSTREAM_KEYPOINT_URL` (optional): real keypoint model endpoint
- `UPSTREAM_KEYPOINT_TOKEN` (optional): bearer token
- `UPSTREAM_TIMEOUT_MS` (optional, default `20000`)
- `STUB_ON_ERROR` (optional, default `true`)

## Behavior

- If `UPSTREAM_KEYPOINT_URL` is set and reachable, this function proxies to upstream.
- If upstream is missing or fails and `STUB_ON_ERROR=true`, it returns a stub `analysis`.
- Response format is compatible with `keypointInfer` normalization.
