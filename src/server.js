import express from "express";
import {
  createUser,
  getAllUsers,
  getUserById,
  getUserByToken,
  deleteUser,
  getMessageLogs,
} from "./database.js";
import {
  startSession,
  stopSession,
  sendMessage,
  waitForQR,
  getAllSessions,
  getSession,
} from "./sessions.js";

export function createServer() {
  const app = express();
  // Allow requests from any origin (browser, Postman, etc.)
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-token");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.use(express.json());

  // ── Auth Middleware ────────────────────────────────────────────────────────

  function requireApiToken(req, res, next) {
    const token =
      req.headers["x-api-token"] || req.body?.api_token || req.query?.api_token;

    if (!token) {
      return res.status(401).json({ error: "Missing API token" });
    }

    const user = getUserByToken(token);
    if (!user) {
      return res.status(403).json({ error: "Invalid API token" });
    }

    req.user = user;
    next();
  }

  // ── Admin: Manage Users ────────────────────────────────────────────────────

  /**
   * POST /admin/users
   * Body: { label: "My Phone" }
   * Creates a new user + API token
   */
  app.post("/admin/users", (req, res) => {
    const { label } = req.body;
    if (!label) return res.status(400).json({ error: "label is required" });

    const user = createUser(label);
    res.status(201).json({
      message: "User created. Use the api_token to authenticate requests.",
      user,
    });
  });

  /**
   * GET /admin/users
   * Lists all registered users
   */
  app.get("/admin/users", (req, res) => {
    const users = getAllUsers();
    const sessions = getAllSessions();

    const enriched = users.map((u) => ({
      ...u,
      live_status: sessions[u.id]?.status ?? "no_session",
    }));

    res.json({ users: enriched });
  });

  /**
   * DELETE /admin/users/:id
   * Removes a user and stops their session
   */
  app.delete("/admin/users/:id", (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    stopSession(user.id);
    deleteUser(user.id);
    res.json({ message: `User ${user.label} deleted` });
  });

  // ── Session Control ────────────────────────────────────────────────────────

  /**
   * POST /session/start
   * Header: x-api-token
   * Starts (or restarts) the WhatsApp session for this user
   */
  app.post("/session/start", requireApiToken, async (req, res) => {
    try {
      await startSession(req.user);
      res.json({ message: "Session starting. Call /session/qr to get the QR code." });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * GET /session/qr
   * Header: x-api-token
   * Returns the current QR code as a string (base64 for the client to render)
   * Waits up to 30s for it to become available
   */
  app.get("/session/qr", requireApiToken, async (req, res) => {
    try {
      const qr = await waitForQR(req.user.id, 30000);
      res.json({ qr, hint: "Scan this QR string with a QR renderer or use the terminal output" });
    } catch (err) {
      res.status(408).json({ error: err.message });
    }
  });

  /**
   * GET /session/status
   * Header: x-api-token
   * Returns current connection status
   */
  app.get("/session/status", requireApiToken, (req, res) => {
    const session = getSession(req.user.id);
    res.json({
      user_id: req.user.id,
      label: req.user.label,
      phone_number: req.user.phone_number,
      db_status: req.user.status,
      live_status: session?.status ?? "no_session",
    });
  });

  /**
   * POST /session/stop
   * Header: x-api-token
   * Disconnects the session (doesn't delete auth — can reconnect)
   */
  app.post("/session/stop", requireApiToken, (req, res) => {
    stopSession(req.user.id);
    res.json({ message: "Session stopped" });
  });

  // ── Messaging ──────────────────────────────────────────────────────────────

  /**
   * POST /send
   * Header: x-api-token  (or body field api_token)
   * Body: { to: "201012345678", message: "Hello!" }
   *
   * Sends a WhatsApp message from the authenticated user's number.
   */
  app.post("/send", requireApiToken, async (req, res) => {
    const { to, message } = req.body;

    if (!to || !message) {
      return res.status(400).json({ error: "to and message are required" });
    }

    try {
      await sendMessage(req.user.id, to, message);
      res.json({
        success: true,
        from: req.user.phone_number,
        to,
        message,
      });
    } catch (err) {
      res.status(503).json({ error: err.message });
    }
  });

  /**
   * GET /logs
   * Header: x-api-token
   * Query: ?limit=50
   * Returns sent message history for this user
   */
  app.get("/logs", requireApiToken, (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const logs = getMessageLogs(req.user.id, limit);
    res.json({ logs });
  });

  // ── Health ─────────────────────────────────────────────────────────────────

  app.get("/health", (req, res) => {
    res.json({ status: "ok", sessions: Object.keys(getAllSessions()).length });
  });

  return app;
}