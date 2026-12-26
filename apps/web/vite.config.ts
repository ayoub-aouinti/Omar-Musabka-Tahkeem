import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// `@tahkeem/shared` ships a real ESM build (`exports.import`), so Vite reads its
// named exports directly — no CJS→ESM interop, and no pre-bundled copy that can
// go stale against a rebuilt `dist/`. Excluding the linked workspace package
// from the dep cache means `pnpm shared:build` is picked up on the next request
// instead of after a manual `vite --force`.
export default defineConfig(({ mode }) => {
  // The app calls the API at the same-origin path `/api`. In development that
  // path is proxied to `API_PROXY_TARGET` — a local API by default, or a
  // deployed one (set it in apps/web/.env.local). Going through the proxy means
  // the browser never makes a cross-origin request, so the target's CORS
  // configuration does not have to list this dev server.
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.API_PROXY_TARGET || "http://localhost:3001";

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": { target, changeOrigin: true, secure: true },
      },
    },
    optimizeDeps: {
      exclude: ["@tahkeem/shared"],
    },
  };
});
