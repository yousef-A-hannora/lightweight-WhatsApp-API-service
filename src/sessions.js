import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode-terminal";
import { mkdirSync } from "fs";
import { updateUserStatus, logMessage } from "./database.js";

// Map of userId -> { sock, qr, status }
const sessions = new Map();

// Pending QR resolvers: userId -> resolve fn
const qrResolvers = new Map();

export function getSession(userId) {
  return sessions.get(userId);
}

export function getAllSessions() {
  const result = {};
  for (const [id, session] of sessions.entries()) {
    result[id] = { status: session.status, qr: session.qr || null };
  }
  return result;
}

export async function startSession(user) {
  const { id, auth_folder } = user;

  if (sessions.has(id)) {
    const existing = sessions.get(id);
    if (existing.status === "open") {
      console.log(`Session ${id} already connected`);
      return;
    }
    // Clean up stale session
    try { existing.sock?.end(); } catch {}
    sessions.delete(id);
  }

  const folder = `./${auth_folder}`;
  mkdirSync(folder, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(folder);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
  });

  sessions.set(id, { sock, status: "connecting", qr: null });

  sock.ev.on("connection.update", async (update) => {
    const { connection, qr, lastDisconnect } = update;

    const session = sessions.get(id);
    if (!session) return;

    if (qr) {
      session.qr = qr;
      session.status = "qr_pending";
      sessions.set(id, session);
      updateUserStatus(id, "qr_pending");

      // Print to terminal for visibility
      console.log(`\n📱 QR Code for user [${user.label}] (${id}):`);
      QRCode.generate(qr, { small: true });

      // Resolve any waiting HTTP request
      if (qrResolvers.has(id)) {
        qrResolvers.get(id)(qr);
        qrResolvers.delete(id);
      }
    }

    if (connection === "open") {
      session.status = "open";
      session.qr = null;
      sessions.set(id, session);

      const phoneNumber = sock.user?.id?.split(":")[0] || null;
      updateUserStatus(id, "open", phoneNumber);
      console.log(`✅ [${user.label}] Connected — ${phoneNumber}`);
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;

      session.status = loggedOut ? "logged_out" : "disconnected";
      sessions.set(id, session);
      updateUserStatus(id, session.status);

      console.log(
        `❌ [${user.label}] Disconnected — ${loggedOut ? "logged out" : "reconnecting..."}`
      );

      if (!loggedOut) {
        setTimeout(() => startSession(user), 5000);
      }
    }
  });

  sock.ev.on("creds.update", saveCreds);
}

export function stopSession(userId) {
  const session = sessions.get(userId);
  if (session) {
    try { session.sock?.end(); } catch {}
    sessions.delete(userId);
  }
}

/**
 * Returns the QR string for a user session.
 * Waits up to `timeout` ms if QR not yet available.
 */
export function waitForQR(userId, timeout = 30000) {
  const session = sessions.get(userId);

  if (session?.qr) {
    return Promise.resolve(session.qr);
  }

  return new Promise((resolve, reject) => {
    qrResolvers.set(userId, resolve);
    setTimeout(() => {
      qrResolvers.delete(userId);
      reject(new Error("QR code timeout — try again"));
    }, timeout);
  });
}

/**
 * Sends a WhatsApp message from a user session.
 * to: phone number with country code, e.g. "201012345678"
 */
export async function sendMessage(userId, to, text) {
  const session = sessions.get(userId);

  if (!session || session.status !== "open") {
    throw new Error(`Session not connected (status: ${session?.status ?? "not found"})`);
  }

  // WhatsApp JID format
  const jid = to.includes("@") ? to : `${to.replace(/[^0-9]/g, "")}@s.whatsapp.net`;

  await session.sock.sendMessage(jid, { text });
  logMessage(userId, to, text, "sent");
}
