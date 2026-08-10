# Vercel Deployment 404 Issue Report: TanStack Start (v1)

## Overview
A newly developed web application utilizing **TanStack Start (v1.167.14)** and **Vite (v7.3.1)** is successfully building on Vercel but consistently returning a `404 Not Found` upon visiting the deployment URL. 

Despite multiple configuration attempts to enforce a Vercel-native serverless output, the build engine (Nitro/Vinxi via TanStack Start) defaults to a generic Node output (`dist/server/server.js`) and fails to generate the required `.vercel/output` folder, leaving Vercel unable to route the SSR application correctly.

## Tech Stack
*   **Framework:** `@tanstack/react-start` (^1.167.14)
*   **Bundler:** `vite` (^7.3.1)
*   **Router:** `@tanstack/react-router` (^1.168.0)
*   **Deployment Target:** Vercel

## The Core Issue
1.  **Missing `.vercel/output` Directory:** When running `npm run build`, TanStack Start should ideally recognize the Vercel environment (or respect the `preset: "vercel"` configuration) and utilize Nitro to compile a `.vercel/output` directory. It does not. It strictly outputs to `dist/client` and `dist/server`.
2.  **Incompatible Handler Export:** The generated `dist/server/server.js` file exports an object containing a `fetch` method (a Web Standard Response format common in Edge/Cloudflare environments), rather than a standard Node.js `(req, res)` HTTP handler.
3.  **Vercel Routing Failure:** Because `.vercel/output` is missing, Vercel either attempts to serve `dist/client` statically (resulting in a 404 because there is no `index.html`), or fails to adapt the `server.js` `fetch` export when explicitly routed via `vercel.json` using `@vercel/node`.

---

## What We Have Tried

### Attempt 1: Standard Vite Plugin Preset
We configured `vite.config.ts` to pass the `vercel` preset directly into the TanStack Start plugin. 
**Result:** Build succeeds, but outputs to `dist/`. No `.vercel` folder generated.

```typescript
// vite.config.ts
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    tanstackStart({
      server: {
        preset: "vercel", // Ignored by the underlying Vinxi/Nitro engine
      },
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
});
```

### Attempt 2: app.config.ts Definition
We attempted to separate the server configuration into `app.config.ts` (as is standard in newer versions of TanStack Start).
**Result:** Build succeeds, but outputs to `dist/`.

```typescript
// app.config.ts
import { defineConfig } from "@tanstack/react-start/config";

export default defineConfig({
  server: {
    preset: "vercel",
  },
});
```

### Attempt 3: Nitro Environment Variables
We overrode the package.json build script to force Nitro and Vinxi environment variables.
**Result:** Build succeeds, but outputs to `dist/`.
```json
// package.json scripts
"scripts": {
  "build": "VINXI_SERVER_PRESET=vercel NITRO_PRESET=vercel vite build"
}
```

### Attempt 4: Explicit Vercel.json Routing
Since we couldn't force the `.vercel/output` generation, we attempted to map the `dist` folder directly using Vercel's legacy builder API.
**Result:** Build succeeds. Vercel attempts to map the server, but still throws a 404, likely because `@vercel/node` cannot properly execute the exported `fetch` object.

```json
// vercel.json
{
  "version": 2,
  "buildCommand": "npm run build",
  "builds": [
    {
      "src": "dist/server/server.js",
      "use": "@vercel/node"
    },
    {
      "src": "dist/client/**",
      "use": "@vercel/static"
    }
  ],
  "routes": [
    {
      "src": "/assets/(.*)",
      "dest": "/dist/client/assets/$1"
    },
    {
      "src": "/(.*)",
      "dest": "/dist/server/server.js"
    }
  ]
}
```

---

## Symptom Details

### Compiled Server Output (`dist/server/server.js`)
At the very end of the compiled server file, TanStack Start outputs the following:

```javascript
// ... [compiled logic]
const fetch = createStartHandler(defaultStreamHandler);
function createServerEntry(entry) {
  return {
    async fetch(...args) {
      return await entry.fetch(...args);
    }
  };
}
const server = createServerEntry({ fetch });
export {
  TSS_SERVER_FUNCTION as T,
  getServerFnById as a,
  createServerFn as c,
  createServerEntry,
  server as default,
  getRequest as g
};
```
As shown above, `export { server as default }` yields an object `{ async fetch() }`. This format is completely standard for **Cloudflare Workers**, but causes failure on **Vercel Node** without an explicit adapter or Edge configuration.

## Requested Resolution
We need to know the official, supported method for configuring `@tanstack/react-start` (^1.167.14) to emit a `(req, res)` Node-compatible handler, or the specific `vercel.json` / `vite.config.ts` configuration required to instruct Vinxi to generate the standard `.vercel/output` directory required for zero-config Vercel SSR deployments.
