/**
 * Private 3D model (GLB) previews for tool results. Provides a `preview_glb` tool, a `publish` service for other
 * extensions, a private conversation-scoped GLB route, and a Three.js viewer registered via `pocket.toolPreview`.
 */
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { defineExtension, defineTool } from "@earendil-works/pi-durable";
import { obj, opt, str } from "@earendil-works/pi-schema";
import { MAX_BYTES, publishModelPreview, readModelPreview } from "./model-preview/store.ts";

async function readBoundedFile(path: string, limit: number): Promise<Buffer> {
    const file = await open(path, constants.O_RDONLY);

    try {
        const stat = await file.stat();

        if (!stat.isFile()) {
            throw new Error("Path is not a regular file.");
        }

        if (stat.size > limit) {
            throw new Error("Model preview exceeds 64 MB.");
        }

        const chunks: Buffer[] = [];
        let size = 0;

        while (true) {
            const length = Math.min(64 * 1024, limit + 1 - size);
            const buffer = Buffer.allocUnsafe(length);
            const { bytesRead } = await file.read(buffer, 0, length, null);

            if (bytesRead === 0) {
                break;
            }

            size += bytesRead;

            if (size > limit) {
                throw new Error("Model preview exceeds 64 MB.");
            }

            chunks.push(buffer.subarray(0, bytesRead));
        }

        return Buffer.concat(chunks, size);
    } finally {
        await file.close();
    }
}

type PocketHost = {
    readonly dataDir: string;
    cwdOf(conversationId: number): string;
};

type PocketWeb = {
    client(entry: string, options?: { access?: "owner" | "steer" | "view" }): void;
    route(
        method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
        path: string,
        handle: (request: {
            params: Record<string, string>;
            sessions(): readonly { id: number }[];
        }) => unknown,
        options?: { access?: "owner" | "steer" | "view" },
    ): void;
    provide(service: unknown): void;
    error(status: number, message: string): Error;
};

export default function createModelPreview(host: PocketHost, web?: PocketWeb) {
    const publish = (conversationId: number, model: Uint8Array) =>
        publishModelPreview(host.dataDir, conversationId, model);

    web?.provide(Object.freeze({ api: 1, publish }));
    web?.client("model-preview", { access: "view" });
    web?.route(
        "GET",
        "files/:conversation/:id",
        async (request) => {
            const rawConversation = request.params.conversation ?? "";

            if (!/^[1-9]\d*$/.test(rawConversation)) {
                throw web.error(400, "Invalid conversation id");
            }

            const conversationId = Number(rawConversation);
            const visible = request.sessions().some((session) => session.id === conversationId);

            if (!visible) {
                throw web.error(404, "Model preview not found");
            }

            const model = await readModelPreview(
                host.dataDir,
                conversationId,
                request.params.id ?? "",
            );

            if (model === undefined) {
                throw web.error(404, "Model preview not found");
            }

            return new Response(new Uint8Array(model), {
                status: 200,
                headers: {
                    "content-type": "model/gltf-binary",
                    "content-disposition": 'attachment; filename="model.glb"',
                    "cache-control": "no-store",
                },
            });
        },
        { access: "view" },
    );

    const previewGlb = defineTool({
        name: "preview_glb",
        description:
            "Attach an interactive 3D preview to this tool result for a self-contained GLB 2.0 file (up to 64 MB).",
        readOnly: true,
        parameters: obj({
            path: str("Path to the .glb file, relative to the session folder or absolute."),
            label: opt(str("Optional short label for the preview button.")),
        }),
        execute: async ({ path, label }, api) => {
            const target = isAbsolute(path) ? path : resolve(host.cwdOf(api.conversationId), path);
            const bytes = await readBoundedFile(target, MAX_BYTES);
            const id = await publish(api.conversationId, bytes);
            const preview = label?.trim()
                ? { kind: "glb", id, label: label.trim() }
                : { kind: "glb", id };

            return {
                output: [{ type: "text", text: `Published 3D preview (${bytes.length} bytes).` }],
                details: { previews: [preview] },
            };
        },
    });

    return defineExtension({
        name: "model-preview",
        tools: [previewGlb],
    });
}
