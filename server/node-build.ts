import path from "path";
import { createServer } from "./index";
import * as express from "express";

const app = createServer();
const port = process.env.PORT || 3000;

// In production, serve the built SPA files
const __dirname = import.meta.dirname;
const distPath = path.join(__dirname, "../spa");

// Serve static files
app.use(express.static(distPath));

// Handle React Router - serve index.html for all non-API routes
// Avoid path-to-regexp patterns entirely by using a middleware without a path.
console.log('Registering catch-all middleware for SPA fallback');
app.use((req, res, next) => {
  // Only handle GET requests
  if (req.method !== "GET") return next();

  // Let API and health routes pass through
  if (req.path.startsWith("/api/") || req.path === "/health") return next();

  // Serve index.html for all other routes (handled by the SPA)
  res.sendFile(path.join(distPath, "index.html"));
});

const server = app.listen(port, () => {
  console.log(`🚀 Fusion Starter server running on port ${port}`);
  console.log(`📱 Frontend: http://localhost:${port}`);
  console.log(`🔧 API: http://localhost:${port}/api`);
});

let isShuttingDown = false;
function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`🛑 Received ${signal}, shutting down gracefully`);

  const forceExitTimer = setTimeout(() => {
    console.error("🛑 Graceful shutdown timeout reached, forcing exit");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((err) => {
    clearTimeout(forceExitTimer);
    if (err) {
      console.error("🛑 Error closing HTTP server:", err);
      process.exit(1);
      return;
    }
    process.exit(0);
  });
}

// Graceful shutdown (M19)
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
