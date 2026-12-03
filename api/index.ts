import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { Resend } from "resend";
import { db } from "@vercel/postgres";
import dotenv from "dotenv";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import * as bcrypt from "bcryptjs";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomBytes } from "crypto";

dotenv.config();

declare module "express-session" {
  interface SessionData {
    userId: number;
  }
}

const PostgresStore = connectPgSimple(session);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = 3000;

// Security Headers
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  frameguard: false,
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "img-src": ["'self'", "data:", "https://raw.githubusercontent.com", "https://play.pokemonshowdown.com", "https://picsum.photos", "https://*.googleusercontent.com"],
      "connect-src": ["*"],
      "frame-ancestors": ["'self'", "https://*.google.com", "https://*.run.app"],
      "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://*", "http://*"],
    },
  },
}));

// Rate Limiting
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Very high limit for dev
  message: { error: "Too many attempts, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== 'production',
});

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 50, // Very high limit
  message: { error: "Too many messages, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== 'production',
});

// Initialize Database (Lazy & Thread-safe)
let isDbInitialized = false;
let dbInitPromise: Promise<void> | null = null;

const initDb = async () => {
  if (isDbInitialized) return;
  if (dbInitPromise) return dbInitPromise;
  
  dbInitPromise = (async () => {
    if (!process.env.POSTGRES_URL) {
      console.warn("POSTGRES_URL not found. Database features will be disabled.");
      return;
    }
    try {
      console.log("Initializing database tables...");
      
      // Users table
      await db.sql`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password TEXT,
          google_id TEXT UNIQUE,
          name TEXT,
          avatar TEXT,
          is_premium BOOLEAN DEFAULT FALSE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `;

      // Migration for is_premium
      await db.sql`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='is_premium') THEN
            ALTER TABLE users ADD COLUMN is_premium BOOLEAN DEFAULT FALSE;
          END IF;
        END $$
      `;

      // Sync data table
      await db.sql`
        CREATE TABLE IF NOT EXISTS sync_data (
          sync_id TEXT PRIMARY KEY,
          user_id INTEGER REFERENCES users(id),
          data JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `;

      // Migration
      await db.sql`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sync_data' AND column_name='user_id') THEN
            ALTER TABLE sync_data ADD COLUMN user_id INTEGER REFERENCES users(id);
          END IF;
        END $$
      `;

      // Session table
      await db.sql`
        CREATE TABLE IF NOT EXISTS "session" (
          "sid" varchar NOT NULL COLLATE "default",
          "sess" json NOT NULL,
          "expire" timestamp(6) NOT NULL
        ) WITH (OIDS=FALSE)
      `;
      
      await db.sql`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_pkey') THEN
            ALTER TABLE "session" ADD CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE;
          END IF;
        END $$
      `;
      
      await db.sql`
        CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire")
      `;

      // One saved record per account; version guards against stale overwrites
      await db.sql`
        CREATE TABLE IF NOT EXISTS user_data (
          user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          data JSONB NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `;

      // Short share links: server-made random id, never edited after creation
      await db.sql`
        CREATE TABLE IF NOT EXISTS shared_items (
          id TEXT PRIMARY KEY,
          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          name TEXT,
          data JSONB NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await db.sql`CREATE INDEX IF NOT EXISTS "IDX_shared_items_user" ON shared_items (user_id)`;

      // Copy each account's latest old-style sync record across. Rows still at
      // version 1 (never saved by the new system) take newer old-style saves.
      await db.sql`
        INSERT INTO user_data (user_id, data, version, updated_at)
        SELECT DISTINCT ON (user_id) user_id, data, 1, updated_at
        FROM sync_data
        WHERE user_id IS NOT NULL AND user_id IN (SELECT id FROM users)
        ORDER BY user_id, updated_at DESC
        ON CONFLICT (user_id) DO UPDATE
          SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
          WHERE user_data.version = 1 AND EXCLUDED.updated_at > user_data.updated_at
      `;

      isDbInitialized = true;
      console.log("Database initialized successfully.");
    } catch (error) {
      console.error("Database initialization failed:", error);
      dbInitPromise = null; // Allow retry
      throw error;
    }
  })();
  
  return dbInitPromise;
};

app.use(express.json({ limit: '10mb' }));

// Middleware to ensure DB is ready - MUST be before session
app.use(async (req, res, next) => {
  // DB is now initialized on startup, but we keep the middleware for safety
  // with a much shorter check if needed, or just next()
  next();
});

// Trust proxy for Cloud Run/Iframe environment
app.set('trust proxy', 1);

// Session Middleware
const sessionConfig: session.SessionOptions = {
  secret: process.env.SESSION_SECRET || "half-dozen-secret-key-123",
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true, // Required for SameSite=None
    sameSite: 'none', // Required for cross-origin iframe
    partitioned: true, // Enable CHIPS for modern browser iframe support
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
  }
};

if (process.env.POSTGRES_URL) {
  sessionConfig.store = new PostgresStore({
    conString: process.env.POSTGRES_URL,
    tableName: 'session',
    createTableIfMissing: false
  });
}

app.use(session(sessionConfig));

// Auth Middleware
const requireAuth = (req: any, res: any, next: any) => {
  if (!req.session.userId) {
    console.warn(`Unauthorized access attempt to ${req.url}. SessionID: ${req.sessionID}`);
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
};

// Auth Routes
app.post("/api/auth/signup", authLimiter, async (req, res) => {
  const { email, password, name, website } = req.body;
  
  // Honeypot check
  if (website) {
    console.log("Bot detected in signup honeypot");
    return res.status(201).json({ user: { id: 0, email: "bot@detected.com", name: "Bot" } });
  }

  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  try {
    const hashedPassword = await bcrypt.hash(password, 8);
    const result = await db.sql`
      INSERT INTO users (email, password, name)
      VALUES (${email}, ${hashedPassword}, ${name || null})
      RETURNING id, email, name;
    `;
    const user = result.rows[0];
    req.session.userId = user.id;
    req.session.save((err) => {
      if (err) {
        console.error("Session save error during signup:", err);
        return res.status(500).json({ error: "Signup failed" });
      }
      res.status(201).json({ user: { id: user.id, email: user.email, name: user.name } });
    });
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: "Email already exists" });
    console.error("Signup error:", error);
    res.status(500).json({ error: "Signup failed" });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await db.sql`SELECT * FROM users WHERE email = ${email}`;
    const user = result.rows[0];

    if (!user || !user.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    req.session.userId = user.id;
    req.session.save((err) => {
      if (err) {
        console.error("Session save error during login:", err);
        return res.status(500).json({ error: "Login failed" });
      }
      res.json({ user: { id: user.id, email: user.email, name: user.name, avatar: user.avatar } });
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed" });
  }
});

app.get("/api/auth/me", async (req, res) => {
  console.log(`Auth Check - SessionID: ${req.sessionID}, UserId: ${req.session.userId}`);
  if (!req.session.userId) return res.json({ user: null });
  try {
    const result = await db.sql`SELECT id, email, name, avatar FROM users WHERE id = ${req.session.userId}`;
    if (result.rows.length === 0) {
      console.warn(`User ${req.session.userId} found in session but not in DB`);
      return res.json({ user: null });
    }
    const user = result.rows[0];
    res.json({ user: { id: user.id, email: user.email, name: user.name, avatar: user.avatar } });
  } catch (error) {
    console.error("Auth Me Error:", error);
    res.status(500).json({ error: "Failed to fetch user" });
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

// Contact form: clean the submission before it is emailed
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const buildContactEmail = (body: any): { error: string } | { subject: string; html: string; text: string; replyTo: string } => {
  const clean = (v: unknown, max: number) =>
    (typeof v === "string" ? v : "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "") // control characters
      .trim()
      .slice(0, max);
  const name = clean(body?.name, 100).replace(/[\r\n]+/g, " ");
  const email = clean(body?.email, 254);
  const message = clean(body?.message, 5000);

  if (!EMAIL_RE.test(email)) return { error: "Please enter a valid email address." };
  if (!message) return { error: "Please enter a message." };

  return {
    subject: `Contact Form: ${name || "New Submission"}`,
    replyTo: email,
    html: `
        <h1>New Contact Form Submission</h1>
        <p><strong>Name:</strong> ${name ? escapeHtml(name) : "Not provided"}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Message:</strong></p>
        <p style="white-space: pre-wrap">${escapeHtml(message)}</p>
      `,
    text: `Name: ${name || "Not provided"}\nEmail: ${email}\n\nMessage:\n${message}`,
  };
};

// Delete the logged-in user's account and everything stored for it
app.post("/api/auth/delete-account", authLimiter, requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  const { password } = req.body || {};
  if (!password) return res.status(400).json({ error: "Please enter your password to confirm." });

  const client = await db.connect();
  try {
    const result = await client.sql`SELECT password FROM users WHERE id = ${userId}`;
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: "Account not found" });
    if (!user.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Incorrect password" });
    }

    await client.sql`BEGIN`;
    await client.sql`DELETE FROM shared_items WHERE user_id = ${userId}`;
    await client.sql`DELETE FROM user_data WHERE user_id = ${userId}`;
    await client.sql`DELETE FROM sync_data WHERE user_id = ${userId}`;
    await client.sql`DELETE FROM "session" WHERE sess->>'userId' = ${String(userId)}`;
    await client.sql`DELETE FROM users WHERE id = ${userId}`;
    await client.sql`COMMIT`;

    console.log(`Account ${userId} deleted at user request`);
    req.session.destroy(() => res.json({ success: true }));
  } catch (error) {
    await client.sql`ROLLBACK`.catch(() => {});
    console.error("Delete account error:", error);
    res.status(500).json({ error: "Failed to delete account" });
  } finally {
    client.release();
  }
});

// API Routes
app.post("/api/contact", contactLimiter, async (req, res) => {
  const { website } = req.body;

  // Honeypot check
  if (website) {
    console.log("Bot detected in contact honeypot");
    return res.status(200).json({ success: true, data: { id: "bot" } });
  }

  const resendKey = process.env.RESEND_API_KEY;

  if (!resendKey) {
    console.error("RESEND_API_KEY not configured");
    return res.status(500).json({ error: "Email service not configured" });
  }

  const built = buildContactEmail(req.body);
  if ("error" in built) return res.status(400).json({ error: built.error });

  const resend = new Resend(resendKey);

  try {
    const { data, error } = await resend.emails.send({
      from: "Half Dozen Contact <info@halfdozen.ca>",
      to: ["info@halfdozen.ca"],
      subject: built.subject,
      replyTo: built.replyTo,
      html: built.html,
      text: built.text,
    });

    if (error) {
      console.error("Resend error details:", error);
      return res.status(500).json({ 
        error: "Failed to send email", 
        details: error.message || "Unknown Resend error" 
      });
    }

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Contact error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Account data: the server picks the record from the login, never from the request
const MAX_USER_DATA_BYTES = 3 * 1024 * 1024;

app.get("/api/me/data", requireAuth, async (req, res) => {
  try {
    const { rows } = await db.sql`SELECT data, version FROM user_data WHERE user_id = ${req.session.userId}`;
    if (rows.length === 0) return res.json({ data: null, version: 0 });
    res.json({ data: rows[0].data, version: rows[0].version });
  } catch (error) {
    console.error("Load user data error:", error);
    res.status(500).json({ error: "Failed to load your data" });
  }
});

app.put("/api/me/data", requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  const { data, version } = req.body || {};
  if (!data || typeof data !== "object" || !Number.isInteger(version) || version < 0) {
    return res.status(400).json({ error: "Missing data or version" });
  }
  const json = JSON.stringify(data);
  if (json.length > MAX_USER_DATA_BYTES) return res.status(413).json({ error: "Saved data is too large" });

  try {
    const result = version === 0
      ? await db.sql`
          INSERT INTO user_data (user_id, data, version) VALUES (${userId}, ${json}, 1)
          ON CONFLICT (user_id) DO NOTHING RETURNING version`
      : await db.sql`
          UPDATE user_data SET data = ${json}, version = version + 1, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ${userId} AND version = ${version} RETURNING version`;

    if (result.rows.length > 0) {
      if (data.profile) {
        await db.sql`UPDATE users SET name = ${data.profile.name ?? null}, avatar = ${data.profile.avatar ?? null} WHERE id = ${userId}`;
      }
      return res.json({ version: result.rows[0].version });
    }

    // Someone else (another tab or device) saved first: send back the newer copy
    const { rows } = await db.sql`SELECT data, version FROM user_data WHERE user_id = ${userId}`;
    res.status(409).json({ error: "Newer data exists", data: rows[0]?.data ?? null, version: rows[0]?.version ?? 0 });
  } catch (error) {
    console.error("Save user data error:", error);
    res.status(500).json({ error: "Failed to save your data" });
  }
});

// Short share links
const shareLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: "Too many share links, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});

const SHARE_ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const SHARE_ID_RE = /^[A-Za-z0-9]{10}$/;
const MAX_SHARE_BYTES = 16 * 1024;

const newShareId = () => {
  const bytes = randomBytes(10);
  let id = "";
  for (const b of bytes) id += SHARE_ID_CHARS[b % SHARE_ID_CHARS.length];
  return id;
};

const isValidSharePayload = (p: any) =>
  p && typeof p === "object" && p.v === 2 && (p.t === "t" || p.t === "p") && p.d && typeof p.d === "object";

app.post("/api/share", shareLimiter, async (req, res) => {
  const payload = req.body?.payload;
  if (!isValidSharePayload(payload)) return res.status(400).json({ error: "Invalid share data" });
  const json = JSON.stringify(payload);
  if (json.length > MAX_SHARE_BYTES) return res.status(413).json({ error: "Share data is too large" });

  const kind = payload.t === "t" ? "team" : "pokemon";
  const rawName = payload.d.n;
  const name = typeof rawName === "string" ? rawName.slice(0, 80) : null;
  const userId = req.session.userId || null;

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const id = newShareId();
      const result = await db.sql`
        INSERT INTO shared_items (id, user_id, kind, name, data) VALUES (${id}, ${userId}, ${kind}, ${name}, ${json})
        ON CONFLICT (id) DO NOTHING RETURNING id`;
      if (result.rows.length > 0) return res.status(201).json({ id });
    }
    res.status(500).json({ error: "Could not create a link, please try again" });
  } catch (error) {
    console.error("Create share error:", error);
    res.status(500).json({ error: "Failed to create share link" });
  }
});

app.get("/api/share/mine", requireAuth, async (req, res) => {
  try {
    const { rows } = await db.sql`
      SELECT id, kind, name, created_at FROM shared_items WHERE user_id = ${req.session.userId}
      ORDER BY created_at DESC LIMIT 200`;
    res.json({ shares: rows });
  } catch (error) {
    console.error("List shares error:", error);
    res.status(500).json({ error: "Failed to load your share links" });
  }
});

app.get("/api/share/:id", async (req, res) => {
  const { id } = req.params;
  if (!SHARE_ID_RE.test(id)) return res.status(404).json({ error: "Share link not found" });
  try {
    const { rows } = await db.sql`SELECT data FROM shared_items WHERE id = ${id}`;
    if (rows.length === 0) return res.status(404).json({ error: "Share link not found" });
    res.json({ payload: rows[0].data });
  } catch (error) {
    console.error("Load share error:", error);
    res.status(500).json({ error: "Failed to load share link" });
  }
});

app.delete("/api/share/:id", requireAuth, async (req, res) => {
  try {
    const result = await db.sql`DELETE FROM shared_items WHERE id = ${req.params.id} AND user_id = ${req.session.userId} RETURNING id`;
    if (result.rows.length === 0) return res.status(404).json({ error: "Share link not found" });
    res.json({ success: true });
  } catch (error) {
    console.error("Delete share error:", error);
    res.status(500).json({ error: "Failed to delete share link" });
  }
});

// Old backup keys (SYNC-...): read-only until they are retired
app.get("/api/sync/load/:id", async (req, res) => {
  if (!process.env.POSTGRES_URL) {
    return res.status(503).json({ error: "Database not configured" });
  }
  const { id } = req.params;
  try {
    const { rows } = await db.sql`
      SELECT data FROM sync_data WHERE sync_id = ${id};
    `;
    if (rows.length === 0) {
      return res.status(404).json({ error: "Sync data not found" });
    }
    res.status(200).json({ data: rows[0].data });
  } catch (error) {
    console.error("Sync load error:", error);
    res.status(500).json({ error: "Failed to load sync data" });
  }
});

app.get("/api/health", (req, res) => {
  res.json({ 
    status: "ok", 
    env: process.env.NODE_ENV,
    database: process.env.POSTGRES_URL ? "configured" : "missing",
    dbInitialized: isDbInitialized
  });
});

// JSON 404 for API routes
app.use("/api", (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.url}` });
});

// Global Error Handler
app.use((err: any, req: any, res: any, next: any) => {
  console.error("Global Error:", err);
  res.status(500).json({ error: "Internal Server Error", message: err.message });
});

// Setup Vite or Static serving
async function startServer() {
  // Initialize DB on startup
  try {
    await initDb();
  } catch (err) {
    console.error("Critical: Initial DB initialization failed:", err);
  }

  if (process.env.NODE_ENV !== "production") {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
      console.log("Vite middleware loaded");
    } catch (err) {
      console.error("Failed to load Vite middleware:", err);
    }
  } else {
    app.use(express.static(path.resolve(__dirname, "..", "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.resolve(__dirname, "..", "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

export default app;
