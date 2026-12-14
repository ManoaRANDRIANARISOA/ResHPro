import "dotenv/config";
import { randomUUID } from "node:crypto";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import usersRouter from "./routes/users";
import superadminRouter from "./routes/superadmin";

export interface CreateServerOptions {
  configureRoutes?: (app: express.Express) => void;
}

/**
 * Middleware global d'erreurs HTTP JSON (M19) :
 * journalise côté serveur avec un requestId de corrélation sans exposer de stack trace ni message interne brut.
 */
export function apiErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const headerId = req.headers["x-request-id"];
  const requestId =
    typeof headerId === "string" && headerId.trim()
      ? headerId.trim()
      : randomUUID();

  const isJsonSyntaxError =
    err instanceof SyntaxError &&
    "status" in err &&
    (err as SyntaxError & { status?: unknown }).status === 400;

  if (isJsonSyntaxError) {
    return res.status(400).json({
      success: false,
      error: "Requête JSON invalide",
      requestId,
    });
  }

  console.error(`[API Error] requestId=${requestId} ${req.method} ${req.originalUrl}`, err);
  return res.status(500).json({
    success: false,
    error: "Erreur interne du serveur",
    requestId,
  });
}

export function createServer(options?: CreateServerOptions) {
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Compatibilité serverless-http (Netlify Functions) : Express 5 / body-parser laisse un Buffer brut
  // lorsque serverless-http pré-remplit req.body ; on le décode proprement selon Content-Type.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (Buffer.isBuffer(req.body) || typeof req.body === "string") {
      const contentType = String(req.headers["content-type"] || "").toLowerCase();
      const rawText = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : req.body;
      if (!rawText.trim()) {
        req.body = {};
      } else if (contentType.includes("application/json")) {
        try {
          req.body = JSON.parse(rawText);
        } catch {
          const syntaxErr = new SyntaxError("JSON invalide") as SyntaxError & {
            status?: number;
          };
          syntaxErr.status = 400;
          return next(syntaxErr);
        }
      } else if (contentType.includes("application/x-www-form-urlencoded")) {
        req.body = Object.fromEntries(new URLSearchParams(rawText));
      }
    }
    next();
  });

  // Health check
  app.get("/health", (_req, res) => res.status(200).send("OK"));

  // Example API routes
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  app.get("/api/demo", handleDemo);
  app.use("/api/users", usersRouter);
  app.use("/api/superadmin", superadminRouter);

  options?.configureRoutes?.(app);

  // Gestionnaire d'erreurs global en fin de chaîne API
  app.use("/api", apiErrorHandler);

  return app;
}
