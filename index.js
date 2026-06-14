import { initDB, getAllUsers } from "./src/database.js";
import { startSession } from "./src/sessions.js";
import { createServer } from "./src/server.js";

const PORT =  3333;

async function main() {
  // 1. Init database
  await initDB();

  // 2. Auto-reconnect all existing users that were connected before
  const users = getAllUsers();
  const activeUsers = users.filter(
    (u) => u.status === "open" || u.status === "disconnected"
  );

  if (activeUsers.length > 0) {
    console.log(`🔄 Restoring ${activeUsers.length} session(s)...`);
    for (const user of activeUsers) {
      await startSession(user);
    }
  }

  // 3. Start HTTP server
  const app = createServer();
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-token");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  })
  app.listen(PORT, () => {
    console.log(`\n🚀 WhatsApp API running on http://localhost:${PORT}`);
    console.log(`\nEndpoints:`);
    console.log(`  POST   /admin/users          — Register a new number`);
    console.log(`  GET    /admin/users          — List all users`);
    console.log(`  DELETE /admin/users/:id      — Remove a user`);
    console.log(`  POST   /session/start        — Start WA session (needs x-api-token)`);
    console.log(`  GET    /session/qr           — Get QR to scan`);
    console.log(`  GET    /session/status       — Connection status`);
    console.log(`  POST   /session/stop         — Disconnect`);
    console.log(`  POST   /send                 — Send a message`);
    console.log(`  GET    /logs                 — Message history`);
    console.log(`  GET    /health               — Health check\n`);
  });
}

main().catch(console.error);
