// The page Cloudflare answers an unknown address with (wrangler.jsonc: "404-page"), built in its own pass
// after the app (package.json "build"), so the app's bundle and its stylesheet order stay as they are.
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  publicDir: false,
  build: {
    target: "es2022", outDir: "dist", emptyOutDir: false,
    rollupOptions: { input: fileURLToPath(new URL("404.html", import.meta.url)) },
  },
});
