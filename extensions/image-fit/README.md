Fits images to the conversation model's limits before storage and before every provider request.

The tool-time `afterTool` hook reuses Pi Durable's `createFitImagesExtension(host.images)` to fit every top-level tool result, including MCP results and codemode `image()` output, before it enters history. The default cap is 2000 pixels per side, matching `read` and `browser`.

The request-time `beforeRequest` hook checks PNG, JPEG, GIF and WebP headers in user and tool-result messages. It shrinks oversized images for that request only, without changing storage, and replaces an image that cannot be prepared with its omission note. A bounded cache keeps the last 64 resized results so retries do not repeatedly encode the same image; model-limit changes invalidate a cached result.

[Anthropic's vision request limits](https://platform.claude.com/docs/en/build-with-claude/vision#request-limits) require each side to be at most 3000 pixels when a request contains more than 20 images. Both hooks apply the model's cap regardless of image count. The request guard revives conversations whose stored history already holds an oversized image: a new message can run without rewriting that history.
