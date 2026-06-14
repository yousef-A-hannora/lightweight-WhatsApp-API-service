# WhatsApp Multi-Token API

A REST API that manages multiple WhatsApp accounts via Baileys, backed by SQLite.

## Stack
- **Baileys** — WhatsApp Web client
- **sql.js** — Pure-JS SQLite (no native build needed)
- **Express** — REST API

## Setup

```bash
npm install
node index.js
```

Server starts on `http://localhost:3000` (override with `PORT` env var).

---

## Workflow

### 1. Register a number

```bash
curl -X POST http://localhost:3000/admin/users \
  -H "Content-Type: application/json" \
  -d '{"label": "My Personal Phone"}'
```

Response:
```json
{
  "user": {
    "id": "uuid...",
    "label": "My Personal Phone",
    "api_token": "wapi_abc123...",
    "auth_folder": "auth_abc...",
    "status": "disconnected"
  }
}
```

Save the `api_token` — you'll use it for all requests with this number.

---

### 2. Start a session

```bash
curl -X POST http://localhost:3000/session/start \
  -H "x-api-token: wapi_abc123..."
```

---

### 3. Get QR code

```bash
curl http://localhost:3000/session/qr \
  -H "x-api-token: wapi_abc123..."
```

The QR string is also printed in the terminal. Scan it with WhatsApp on your phone:
**Settings → Linked Devices → Link a Device**

---

### 4. Check status

```bash
curl http://localhost:3000/session/status \
  -H "x-api-token: wapi_abc123..."
```

---

### 5. Send a message

```bash
curl -X POST http://localhost:3000/send \
  -H "x-api-token: wapi_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "to": "201012345678",
    "message": "Hello from the API!"
  }'
```

- `to` = phone number with country code, no `+` or spaces
- The message is sent from whichever number that `api_token` belongs to

---

### 6. View sent message logs

```bash
curl http://localhost:3000/logs \
  -H "x-api-token: wapi_abc123..."
```

---

## Multiple Numbers

Just repeat steps 1–4 for each phone number. Each gets its own `api_token`.
Use the right token when calling `/send` to choose which number sends the message.

```bash
# Send from Number A
curl -X POST http://localhost:3000/send \
  -H "x-api-token: wapi_AAAAAA..." \
  -d '{"to": "...", "message": "From A"}'

# Send from Number B
curl -X POST http://localhost:3000/send \
  -H "x-api-token: wapi_BBBBBB..." \
  -d '{"to": "...", "message": "From B"}'
```

---

## All Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/admin/users` | None | Register new number |
| GET | `/admin/users` | None | List all users |
| DELETE | `/admin/users/:id` | None | Remove user |
| POST | `/session/start` | ✅ | Start WA session |
| GET | `/session/qr` | ✅ | Get QR code (waits 30s) |
| GET | `/session/status` | ✅ | Connection status |
| POST | `/session/stop` | ✅ | Disconnect session |
| POST | `/send` | ✅ | Send a message |
| GET | `/logs` | ✅ | Message history |
| GET | `/health` | None | Health check |

**Auth** = send `x-api-token: wapi_...` in headers (or `api_token` in body/query).

---

## Database

SQLite file: `whatsapp.db` in the project root.

**`users` table**
| Column | Description |
|--------|-------------|
| id | UUID |
| label | Friendly name |
| phone_number | Auto-filled after scan |
| api_token | Bearer token for API calls |
| auth_folder | Folder with Baileys session files |
| status | disconnected / qr_pending / open / logged_out |

**`message_log` table**
| Column | Description |
|--------|-------------|
| id | UUID |
| user_id | Who sent it |
| to_number | Recipient |
| message | Text content |
| status | sent / failed |
| sent_at | Timestamp |
