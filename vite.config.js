import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";

// Which packages go into the long-lived vendor chunks (see build.rollupOptions below).
const VENDOR_REACT = new Set(["react", "react-dom", "scheduler", "react-router", "react-router-dom"]);
const VENDOR_STATE = new Set(["@reduxjs/toolkit", "redux", "redux-thunk", "reselect", "immer", "react-redux", "use-sync-external-store", "axios"]);

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Empty prefix loads every var, so PORT stays server-side (not exposed to the client bundle).
  const env = loadEnv(mode, process.cwd(), "");
  const port = Number(env.PORT) || 3000;

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    // strictPort: fail loudly if PORT is taken instead of silently moving to the next free port.
    server: {
      port,
      strictPort: true,
      open: false,
    },
    preview: {
      port,
      strictPort: true,
    },
    build: {
      rollupOptions: {
        output: {
          // Long-lived vendor chunks so app releases don't re-download React. A function, not a
          // list of package names: a list only caught each package's entry file, so the renderer
          // itself (react-dom/client, ~170 kB) stayed in the app's own chunk and was fetched again
          // after every release.
          manualChunks(id) {
            const path = id.replaceAll("\\", "/");
            const at = path.lastIndexOf("/node_modules/");
            if (at < 0) return undefined; // our own code
            const parts = path.slice(at + "/node_modules/".length).split("/");
            const pkg = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
            if (VENDOR_REACT.has(pkg)) return "react";
            if (VENDOR_STATE.has(pkg)) return "state";
            if (pkg === "lucide-react") return "icons";
            return undefined; // everything else (jspdf, html2canvas, …) stays with the page that loads it
          },
        },
      },
    },
  };
});
