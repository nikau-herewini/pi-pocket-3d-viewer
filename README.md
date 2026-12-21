# pocket-model-preview

A [Pi Pocket](https://github.com/nikau-herewini/pi-pocket) drop-in extension that adds private, conversation-scoped 3D GLB model previews to tool results using Pi Pocket's `pocket.toolPreview` extension point.

## Features

- **Interactive 3D viewer (`View in 3D`):** Opens a WebGL 2 Three.js viewer inside a Pi Pocket sheet with orbit, pan, zoom, keyboard controls, camera reset, and GLB download.
- **Private & strict:** GLB files are stored content-addressed under `<dataDir>/x.model-previews/<conversation>/`, served only to signed-in users who can see that conversation (`request.sessions()`), and strictly validated on both server and client (self-contained GLB 2.0 up to 64 MB, embedded buffers and PNG/JPEG/WebP textures only, no external URIs).
- **Zero core dependencies:** Three.js (`0.187.0`) is vendored inside `model-preview/vendor/` and lazy-loaded only when a user opens a 3D preview.
- **Composable:**
  - Provides a read-only `preview_glb` tool so Pi can attach a 3D preview for any `.glb` file in the workspace.
  - Exposes a service (`web.provide({ api: 1, publish })`) so other extensions can publish GLB bytes and return `details: { previews: [{ kind: "glb", id }] }`.

## Requirements

- Pi Pocket with the `pocket.toolPreview` extension point (`details.previews`).

## Installation

Copy `model-preview.ts` and the `model-preview/` folder into your Pi Pocket extensions directory (`~/.pi-pocket/extensions/` or `./data/extensions/` in Docker):

```bash
cp -R model-preview.ts model-preview /path/to/data/extensions/
```

Then open **Menu → Extensions** in Pi Pocket and enable **model-preview**.

## Using from another extension

```typescript
const previews = web.use<{
    publish(conversationId: number, model: Uint8Array): Promise<string>;
}>("model-preview");

// Inside a tool's execute handler:
const id = await previews.publish(api.conversationId, glbBytes);

return {
    output: [{ type: "text", text: "Generated 3D model." }],
    details: {
        previews: [{ kind: "glb", id, label: "View in 3D" }],
    },
};
```

## Development

```bash
npm test
```

To refresh the vendored Three.js files after bumping `three` in `package.json`:

```bash
npm install
npm run vendor:three
```
