import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Small pages, one app. `npm start` serves them at /, /plain/, /webmcp/,
// /ui-sdk/, /ui-sdk-tools/ and /declarative/.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        home: "index.html",
        plain: "plain/index.html",
        webmcp: "webmcp/index.html",
        "ui-sdk": "ui-sdk/index.html",
        "ui-sdk-tools": "ui-sdk-tools/index.html",
        declarative: "declarative/index.html",
      },
    },
  },
})
