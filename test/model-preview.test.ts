import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
    publishModelPreview,
    readModelPreview,
    validateGlb,
} from "../model-preview/store.ts";
import { checkModelPreview } from "../model-preview/data.js";

function glb(fields: object, bin?: Buffer): Buffer {
    const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, ...fields }));
    const length = Math.ceil(json.length / 4) * 4;
    const model = Buffer.alloc(20 + length + (bin ? 8 + bin.length : 0), 32);

    model.write("glTF");
    model.writeUInt32LE(2, 4);
    model.writeUInt32LE(model.length, 8);
    model.writeUInt32LE(length, 12);
    model.write("JSON", 16);
    json.copy(model, 20);

    if (bin) {
        model.writeUInt32LE(bin.length, 20 + length);
        model.writeUInt32LE(0x004e4942, 24 + length);
        bin.copy(model, 28 + length);
    }

    return model;
}

test("publishes, validates, and reads content-addressed GLBs per conversation", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "pocket-model-preview-"));

    try {
        const model = glb({ scenes: [{}] });
        const token = await publishModelPreview(dataDir, 7, model);

        assert.match(token, /^[a-f0-9]{64}$/);
        assert.deepEqual(await readModelPreview(dataDir, 7, token), model);
        assert.equal(await readModelPreview(dataDir, 8, token), undefined);
        assert.equal(await readModelPreview(dataDir, 7, "not-a-sha"), undefined);

        // Tampered file fails content-hash verification.
        const stored = join(dataDir, "x.model-previews", "7", `${token}.glb`);

        writeFileSync(stored, glb({ scenes: [{ name: "tampered" }] }));
        assert.equal(await readModelPreview(dataDir, 7, token), undefined);

        // Symlinked file is refused.
        const outside = join(dataDir, "outside.glb");

        writeFileSync(outside, model);
        rmSync(stored);
        symlinkSync(outside, stored);
        assert.equal(await readModelPreview(dataDir, 7, token), undefined);
    } finally {
        rmSync(dataDir, { recursive: true, force: true });
    }
});

test("rejects GLBs with external buffer or image URIs on server and client", () => {
    const externalBuffer = glb({ buffers: [{ uri: "https://example.com/a.bin", byteLength: 4 }] });
    const externalImage = glb({ images: [{ uri: "/must-not-fetch.png" }] });

    assert.throws(() => validateGlb(externalBuffer));
    assert.throws(() => validateGlb(externalImage));
    assert.throws(() => checkModelPreview(externalBuffer.buffer.slice(externalBuffer.byteOffset, externalBuffer.byteOffset + externalBuffer.byteLength)));
    assert.throws(() => checkModelPreview(externalImage.buffer.slice(externalImage.byteOffset, externalImage.byteOffset + externalImage.byteLength)));
});

test("client checkModelPreview accepts embedded PNG textures and rejects non-raster textures", () => {
    const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=",
        "base64",
    );
    const bin = Buffer.alloc(Math.ceil(png.length / 4) * 4);

    png.copy(bin, 0);

    const valid = glb(
        {
            buffers: [{ byteLength: png.length }],
            bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.length }],
            images: [{ bufferView: 0, mimeType: "image/png" }],
        },
        bin,
    );

    assert.doesNotThrow(() =>
        checkModelPreview(valid.buffer.slice(valid.byteOffset, valid.byteOffset + valid.byteLength)),
    );

    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const svgBin = Buffer.alloc(Math.ceil(svg.length / 4) * 4);

    svg.copy(svgBin, 0);

    const badTexture = glb(
        {
            buffers: [{ byteLength: svg.length }],
            bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: svg.length }],
            images: [{ bufferView: 0, mimeType: "image/svg+xml" }],
        },
        svgBin,
    );

    assert.throws(() =>
        checkModelPreview(
            badTexture.buffer.slice(
                badTexture.byteOffset,
                badTexture.byteOffset + badTexture.byteLength,
            ),
        ),
    );
});
