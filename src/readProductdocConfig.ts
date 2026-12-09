import fs from "node:fs/promises";
import path from "node:path";
import {
  CONFIG_FILES,
  parseProductdocConfig,
  type ProductdocConfig,
} from "./productdocConfig.js";

export type ConfigRead =
  | { file: string; config: ProductdocConfig }
  | { file: string; error: string }
  | { file: undefined; config: ProductdocConfig };

export async function readProductdocConfig(
  specDir: string,
): Promise<ConfigRead> {
  let dir = path.resolve(specDir);
  for (;;) {
    for (const rel of CONFIG_FILES) {
      const file = path.join(dir, rel);
      const text = await fs.readFile(file, "utf8").catch(() => undefined);
      if (text !== undefined) {
        try {
          return { file, config: parseProductdocConfig(text) };
        } catch (error) {
          return {
            file,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return { file: undefined, config: {} };
    dir = parent;
  }
}
