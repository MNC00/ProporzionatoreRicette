import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isRecipePath } from "../../.github/skills/valida-ricetta/scripts/validate.mjs";

export async function withRecipeSnapshot(files, action) {
  if (!files || typeof files !== "object" || Array.isArray(files)
    || typeof files["index.json"] !== "string" || typeof action !== "function") {
    throw new Error("Snapshot del ricettario non valido.");
  }
  for (const [file, content] of Object.entries(files)) {
    if ((file !== "index.json" && !isRecipePath(file)) || typeof content !== "string") {
      throw new Error("File dello snapshot non valido.");
    }
  }
  const root = await mkdtemp(join(tmpdir(), "ricettario-worker-"));
  try {
    for (const [file, content] of Object.entries(files)) {
      const path = join(root, ...file.split("/"));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, "utf8");
    }
    return await action(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
