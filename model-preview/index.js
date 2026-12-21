export const pocketApi = 2;

import { checkModelPreview } from "./data.js";

export default function setup(pocket) {
    const { html, useEffect, useRef, useState } = pocket;

    pocket.style("style.css");

    function ModelPreviewSheet({ preview }) {
        const canvas = useRef(null);
        const viewer = useRef(null);
        const [download, setDownload] = useState(null);
        const [ready, setReady] = useState(false);
        const [error, setError] = useState(null);

        useEffect(() => {
            if (!preview?.id || preview?.conversationId == null) {
                setError("Missing model preview reference.");

                return undefined;
            }

            const controller = new AbortController();
            const { signal } = controller;
            const surface = canvas.current;
            let url;

            setReady(false);
            setError(null);
            setDownload(null);

            const load = async () => {
                try {
                    const response = await fetch(
                        `/api/x/${encodeURIComponent(pocket.module)}/files/${encodeURIComponent(preview.conversationId)}/${encodeURIComponent(preview.id)}`,
                        {
                            headers: { "X-Pocket": "1" },
                            signal,
                            redirect: "error",
                            cache: "no-store",
                        },
                    );

                    if (!response.ok) {
                        throw new Error("This model preview is not available.");
                    }

                    const bytes = await response.arrayBuffer();

                    signal.throwIfAborted();
                    checkModelPreview(bytes);
                    url = URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" }));
                    setDownload(url);

                    const { renderModelPreview } = await import("./renderer.js");

                    signal.throwIfAborted();
                    viewer.current = await renderModelPreview(bytes, surface, {
                        signal,
                        onContextLost: () => {
                            setReady(false);
                            setError(
                                "3D rendering stopped. Close and reopen the preview to try again.",
                            );
                        },
                    });

                    if (signal.aborted) {
                        viewer.current.dispose();
                        viewer.current = null;

                        return;
                    }

                    setReady(true);
                } catch (cause) {
                    if (!signal.aborted) {
                        setError(
                            cause instanceof Error ? cause.message : "Could not open the 3D model.",
                        );
                    }
                }
            };

            void load();

            return () => {
                controller.abort();
                viewer.current?.dispose();
                viewer.current = null;

                if (url !== undefined) {
                    URL.revokeObjectURL(url);
                }
            };
        }, [preview?.conversationId, preview?.id]);

        return html`<div class="model-preview-layout" data-no-swipe="1">
            <div class="model-preview-stage">
                <canvas
                    ref=${canvas}
                    tabindex=${ready ? 0 : -1}
                    aria-hidden=${!ready}
                    aria-label="3D model. Arrow keys rotate, Shift and arrow keys pan, plus and minus zoom."
                ></canvas>
                ${
                    !ready &&
                    html`<div class="model-preview-status" role=${error ? "alert" : "status"}>
                        ${error ?? "Loading 3D model…"}
                    </div>`
                }
            </div>
            <footer class="model-preview-bar model-preview-footer">
                ${
                    ready &&
                    html`<p>
                        Drag to rotate. Scroll or pinch to zoom. Right-drag or drag with two fingers
                        to pan.
                    </p>`
                }
                <button
                    class="button"
                    type="button"
                    disabled=${!ready}
                    onClick=${() => viewer.current?.reset()}
                >
                    Reset view
                </button>
                ${
                    download &&
                    html`<a class="button" href=${download} download="model.glb">Download GLB</a>`
                }
            </footer>
        </div>`;
    }

    pocket.sheet({
        id: "viewer",
        title: "3D model",
        wide: true,
        size: "wide",
        component: ModelPreviewSheet,
    });

    if (typeof pocket.toolPreview === "function") {
        pocket.toolPreview({
            id: "glb",
            kind: "glb",
            label: "View in 3D",
            sheet: "viewer",
        });
    }
}
