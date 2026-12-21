import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vendorDir = join(root, "model-preview", "vendor");
const threeDir = join(root, "node_modules", "three");

const files = [
    ["build/three.module.js", "three.module.js"],
    ["build/three.core.js", "three.core.js"],
    ["examples/jsm/loaders/GLTFLoader.js", "GLTFLoader.js"],
    ["examples/jsm/controls/OrbitControls.js", "OrbitControls.js"],
    ["examples/jsm/utils/BufferGeometryUtils.js", "BufferGeometryUtils.js"],
    ["examples/jsm/utils/SkeletonUtils.js", "SkeletonUtils.js"],
];

mkdirSync(vendorDir, { recursive: true });

for (const [src, dest] of files) {
    const source = join(threeDir, src);
    const target = join(vendorDir, dest);

    if (process.argv.includes("--copy")) {
        copyFileSync(source, target);
    }

    if (dest !== "three.module.js" && dest !== "three.core.js") {
        const text = readFileSync(target, "utf8")
            .replaceAll("from 'three'", "from './three.module.js'")
            .replaceAll("from '../utils/BufferGeometryUtils.js'", "from './BufferGeometryUtils.js'")
            .replaceAll("from '../utils/SkeletonUtils.js'", "from './SkeletonUtils.js'");

        writeFileSync(target, text);
    }
}
