import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@beton/kernel": path.resolve(import.meta.dirname, "kernel/src/index.ts"),
			"@beton/design": path.resolve(import.meta.dirname, "design/src/index.ts"),
			"@beton/ir": path.resolve(import.meta.dirname, "ir/src/index.ts"),
			"@beton/target-vsc": path.resolve(import.meta.dirname, "targets/vscode/src/index.ts"),
			"@beton/target-terminal": path.resolve(import.meta.dirname, "targets/terminal/src/index.ts"),
			"@beton/verify": path.resolve(import.meta.dirname, "verify/src/index.ts"),
		},
	},
	test: {
		include: ["kernel/test/**/*.test.ts", "verify/test/**/*.test.ts"],
	},
});
