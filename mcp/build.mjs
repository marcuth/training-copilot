// Gera o servidor MCP em um único arquivo .mjs, sem dependências para instalar.
import { build } from "esbuild"

const tests = process.argv.includes("--tests")

await build({
    entryPoints: tests
        ? [
              "mcp/test/server.test.ts",
              "mcp/test/workout-text.test.ts",
              "mcp/test/workout-tools.test.ts",
              "mcp/test/wellness-tools.test.ts",
          ]
        : ["mcp/src/index.ts"],
    ...(tests
        ? { outdir: "mcp/dist", outExtension: { ".js": ".mjs" } }
        : { outfile: "mcp/dist/training-copilot-mcp.mjs" }),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    legalComments: "none",
    logLevel: "warning",
    define: { "process.env.NODE_ENV": '"production"' },
    // Algumas dependências ainda são CommonJS e chamam require().
    banner: {
        js: '#!/usr/bin/env node\nimport { createRequire } from "node:module"\nconst require = createRequire(import.meta.url)',
    },
})
