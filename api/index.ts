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
import { randomBytes, createHash, randomInt, timingSafeEqual } from "crypto";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";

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
// In production the API only answers with JSON (Vercel serves the pages and sets their
// security headers in vercel.json), so its responses allow nothing to load or frame them.
// Locally the same server also serves the app through Vite, which needs looser rules.
const isProd = process.env.NODE_ENV === 'production';
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "same-origin" },
  contentSecurityPolicy: isProd
    ? { directives: { "default-src": ["'none'"], "frame-ancestors": ["'none'"] } }
    : {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          "img-src": ["'self'", "data:", "https://raw.githubusercontent.com", "https://play.pokemonshowdown.com"],
          "connect-src": ["*"],
          "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://www.googletagmanager.com"],
        },
      },
}));

// Rate Limiting
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // sign-in, sign-up, reset and account deletion attempts per IP
  message: { error: "Too many attempts, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== 'production',
});

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  message: { error: "Too many messages, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== 'production',
});

app.use(express.json({ limit: '2mb' })); // largest saved account is ~0.6 MB

// Behind Vercel's proxy: trust it for the client IP (rate limits) and https (secure cookies)
app.set('trust proxy', 1);

// Session Middleware
const sessionConfig: session.SessionOptions = {
  secret: process.env.SESSION_SECRET || (console.error("SESSION_SECRET is not set"), "half-dozen-secret-key-123"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    httpOnly: true,
    // Only sent from halfdozen.ca itself (the app is no longer embedded in another site's frame)
    sameSite: 'lax',
    // Kept so existing sign-ins (set as partitioned cookies) are updated in place, not duplicated
    partitioned: true,
    maxAge: 60 * 24 * 60 * 60 * 1000 // 60 days from login (not extended by activity)
  }
};

if (process.env.POSTGRES_URL) {
  sessionConfig.store = new PostgresStore({
    conString: process.env.POSTGRES_URL,
    tableName: 'session',
    createTableIfMissing: false,
    // Don't write to the database on every request just to extend the expiry,
    // and don't run a background cleanup timer: both keep Neon awake.
    disableTouch: true,
    pruneSessionInterval: false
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

// Clear out expired logins now and then (only on login/signup, so it never wakes the DB on its own)
const pruneExpiredSessions = () => {
  db.sql`DELETE FROM "session" WHERE expire < now()`.catch((err) => console.error("Session prune error:", err));
};

// Sign the browser in with a fresh session id (an id set before sign-in is never reused)
const startSession = (req: any, res: any, userId: number, failMessage: string, done: () => void) => {
  req.session.regenerate((err: any) => {
    if (err) {
      console.error("Session regenerate error:", err);
      return res.status(500).json({ error: failMessage });
    }
    req.session.userId = userId;
    req.session.save((err2: any) => {
      if (err2) {
        console.error("Session save error:", err2);
        return res.status(500).json({ error: failMessage });
      }
      done();
    });
  });
};

// ---------- Supporter access (Ko-fi memberships) ----------
// Off until MEMBERSHIP_LAUNCH (an ISO date in the environment) has passed: until then there
// are no limits at all. After launch, every account created before it is a Founding Trainer
// with full access for life; anyone else needs an active Ko-fi membership for the extras.
const FREE_LIMITS = { teams: 10, nuzlockes: 3 };
const SUPPORT_URL = "https://ko-fi.com/halfdozen";
const membershipLaunch = (): Date | null => {
  const d = process.env.MEMBERSHIP_LAUNCH ? new Date(process.env.MEMBERSHIP_LAUNCH) : null;
  return d && !isNaN(d.getTime()) ? d : null;
};
const limitsLive = () => { const l = membershipLaunch(); return !!l && Date.now() >= l.getTime(); };

interface Access {
  full: boolean; founder: boolean; supporter: boolean; supporterUntil: string | null;
  kofiEmail: string | null; limitsLive: boolean; limits: typeof FREE_LIMITS; supportUrl: string;
}

async function accessFor(userId: number): Promise<Access> {
  const launch = membershipLaunch();
  const { rows } = await db.sql`
    SELECT u.founder, u.created_at, u.kofi_email,
           (SELECT max(s.active_until) FROM supporters s
             WHERE s.email = lower(u.email) OR s.email = u.kofi_email) AS supporter_until
    FROM users u WHERE u.id = ${userId}`;
  const u = rows[0] || {};
  const founder = !!u.founder || (!!launch && !!u.created_at && new Date(u.created_at) < launch);
  const until = u.supporter_until ? new Date(u.supporter_until) : null;
  const supporter = !!until && until.getTime() > Date.now();
  const live = limitsLive();
  return {
    full: !live || founder || supporter, founder, supporter,
    supporterUntil: until ? until.toISOString() : null, kofiEmail: u.kofi_email || null,
    limitsLive: live, limits: FREE_LIMITS, supportUrl: SUPPORT_URL,
  };
}

// Public part of the rules, for signed-out visitors (their data stays in their own browser)
const publicAccess = (): Access => ({
  full: !limitsLive(), founder: false, supporter: false, supporterUntil: null, kofiEmail: null,
  limitsLive: limitsLive(), limits: FREE_LIMITS, supportUrl: SUPPORT_URL,
});

// Auth Routes
app.post("/api/auth/signup", authLimiter, async (req, res) => {
  const { email, password, name, website } = req.body;
  
  // Honeypot check
  if (website) {
    console.log("Bot detected in signup honeypot");
    return res.status(201).json({ user: { id: 0, email: "bot@detected.com", name: "Bot" } });
  }

  if (!email || !password) return res.status(400).json({ error: "Email and password required" });
  const cleanEmail = String(email).trim().toLowerCase();
  if (!EMAIL_RE.test(cleanEmail)) return res.status(400).json({ error: "Enter a valid email address" });
  if (String(password).length < 8) return res.status(400).json({ error: "Use at least 8 characters for your password" });

  try {
    const existing = await db.sql`SELECT 1 FROM users WHERE lower(email) = ${cleanEmail} LIMIT 1`;
    if (existing.rows.length) return res.status(400).json({ error: "An account with that email already exists. Try signing in, or reset your password." });
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.sql`
      INSERT INTO users (email, password, name)
      VALUES (${cleanEmail}, ${hashedPassword}, ${name || null})
      RETURNING id, email, name;
    `;
    const user = result.rows[0];
    pruneExpiredSessions();
    startSession(req, res, user.id, "Signup failed", () =>
      res.status(201).json({ user: { id: user.id, email: user.email, name: user.name } }));
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: "An account with that email already exists. Try signing in, or reset your password." });
    console.error("Signup error:", error);
    res.status(500).json({ error: "Signup failed" });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password) return res.status(401).json({ error: "Invalid email or password" });
    // Emails match whatever the capitals; an exact match is tried first
    const typed = String(email).trim();
    const result = await db.sql`
      SELECT * FROM users WHERE lower(email) = ${typed.toLowerCase()}
      ORDER BY (email = ${typed}) DESC, id`;
    let user: any = null;
    for (const candidate of result.rows) {
      if (candidate.password && await bcrypt.compare(String(password), candidate.password)) { user = candidate; break; }
    }
    if (!user) return res.status(401).json({ error: "Invalid email or password" });

    pruneExpiredSessions();
    startSession(req, res, user.id, "Login failed", () =>
      res.json({ user: { id: user.id, email: user.email, name: user.name, avatar: user.avatar } }));
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed" });
  }
});

app.get("/api/auth/me", async (req, res) => {
  console.log(`Auth Check - SessionID: ${req.sessionID}, UserId: ${req.session.userId}`);
  if (!req.session.userId) return res.json({ user: null, access: publicAccess() });
  try {
    const result = await db.sql`SELECT id, email, name, avatar, wrapped_opt_out FROM users WHERE id = ${req.session.userId}`;
    if (result.rows.length === 0) {
      console.warn(`User ${req.session.userId} found in session but not in DB`);
      return res.json({ user: null, access: publicAccess() });
    }
    const user = result.rows[0];
    const access = await accessFor(user.id).catch((e) => { console.error("Access check error:", e); return publicAccess(); });
    recordActiveDay(user.id).catch(e => console.error("Active day error:", e));
    res.json({ user: { id: user.id, email: user.email, name: user.name, avatar: user.avatar, wrapped: !user.wrapped_opt_out }, access });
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

// Password reset: email a one-time link that lasts an hour
const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: "Too many reset requests, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== 'production',
});

const RESET_TTL_MINUTES = 60;
const MIN_PASSWORD_LENGTH = 8;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
// Links always point at the real site, never at whatever Host header a request sent
const appUrl = () => process.env.APP_URL || (process.env.NODE_ENV === 'production' ? "https://www.halfdozen.ca" : `http://localhost:${PORT}`);

app.post("/api/auth/forgot", resetLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().slice(0, 254);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address" });
  // Same answer whether or not the email has an account, so this can't be used to look people up
  const done = () => res.json({ success: true });

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    console.error("RESEND_API_KEY not configured");
    return res.status(500).json({ error: "Email service not configured" });
  }

  try {
    // Older accounts may differ in capital letters, so match without case
    const result = await db.sql`SELECT id, email FROM users WHERE lower(email) = lower(${email}) ORDER BY id`;
    if (result.rows.length === 0) return done();

    const links: { email: string; url: string }[] = [];
    for (const user of result.rows) {
      const token = randomBytes(32).toString("base64url");
      await db.sql`
        INSERT INTO password_resets (token_hash, user_id, expires_at)
        VALUES (${hashToken(token)}, ${user.id}, now() + make_interval(mins => ${RESET_TTL_MINUTES}))
      `;
      links.push({ email: user.email, url: `${appUrl()}/reset?token=${token}` });
    }
    db.sql`DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'`.catch(() => {});

    const intro = links.length > 1
      ? "More than one Half Dozen account uses this email address. Pick the one you want to reset:"
      : "Someone asked to reset the password for your Half Dozen account.";
    const outro = `The link works once and expires in ${RESET_TTL_MINUTES} minutes. If you didn't ask for this, ignore this email; your password hasn't changed.`;
    const html = `<p>${intro}</p>` +
      links.map(l => `<p>${links.length > 1 ? escapeHtml(l.email) + "<br>" : ""}<a href="${escapeHtml(l.url)}">Choose a new password</a></p>`).join("") +
      `<p>${outro}</p>`;
    const text = `${intro}\n\n` +
      links.map(l => `${links.length > 1 ? l.email + "\n" : ""}${l.url}`).join("\n\n") +
      `\n\n${outro}`;

    const { error } = await new Resend(resendKey).emails.send({
      from: "Half Dozen <info@halfdozen.ca>",
      to: [result.rows[0].email],
      subject: "Reset your Half Dozen password",
      html,
      text,
    });
    if (error) {
      console.error("Reset email error:", error);
      return res.status(500).json({ error: "Couldn't send the email, please try again" });
    }
    done();
  } catch (error) {
    console.error("Forgot password error:", error);
    res.status(500).json({ error: "Something went wrong, please try again" });
  }
});

app.post("/api/auth/reset", authLimiter, async (req, res) => {
  const token = String(req.body?.token || "");
  const password = String(req.body?.password || "");
  if (!token || token.length > 100) return res.status(400).json({ error: "This reset link isn't valid" });
  if (password.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters` });
  if (password.length > 200) return res.status(400).json({ error: "That password is too long" });

  const client = await db.connect();
  try {
    await client.sql`BEGIN`;
    // Claim the token in one step so it can't be used twice
    const claimed = await client.sql`
      UPDATE password_resets SET used_at = now()
      WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()
      RETURNING user_id
    `;
    if (claimed.rows.length === 0) {
      await client.sql`ROLLBACK`;
      return res.status(400).json({ error: "This reset link has expired or was already used. Ask for a new one." });
    }
    const userId = claimed.rows[0].user_id;
    const hashed = await bcrypt.hash(password, 10);
    const updated = await client.sql`UPDATE users SET password = ${hashed} WHERE id = ${userId} RETURNING id, email, name, avatar`;
    // Other reset links and every existing login stop working
    await client.sql`DELETE FROM password_resets WHERE user_id = ${userId} AND used_at IS NULL`;
    await client.sql`DELETE FROM "session" WHERE sess->>'userId' = ${String(userId)}`;
    await client.sql`COMMIT`;

    const user = updated.rows[0];
    const publicUser = { id: user.id, email: user.email, name: user.name, avatar: user.avatar };
    // Sign them straight in on this device
    req.session.regenerate((err) => {
      if (err) return res.json({ success: true, user: null });
      req.session.userId = user.id;
      req.session.save((err2) => res.json({ success: true, user: err2 ? null : publicUser }));
    });
  } catch (error) {
    await client.sql`ROLLBACK`.catch(() => {});
    console.error("Reset password error:", error);
    res.status(500).json({ error: "Something went wrong, please try again" });
  } finally {
    client.release();
  }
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
    await client.sql`DELETE FROM run_shares WHERE user_id = ${userId}`;
    await client.sql`DELETE FROM wrapped_stats WHERE user_id = ${userId}`;
    await client.sql`DELETE FROM soul_links WHERE host_user_id = ${userId} OR guest_user_id = ${userId}`;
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

// ---------- Half Dozen Wrapped: yearly counts per account ----------
// Worked out on the server by comparing each save with the one before. Only counts are kept
// (no event log), per account and calendar year (UTC). Accounts can opt out, which deletes them.
type WrappedCount = [metric: string, key: string, count: number];
const MAX_WRAPPED_EVENTS = 300; // more than this in one save is a restore or bulk import, not play

const speciesKey = (p: any) => String(p?.speciesName || p?.name || "").toLowerCase().slice(0, 40);
const typeKeys = (p: any) => (Array.isArray(p?.types) ? p.types : []).map((t: any) => String(t).toLowerCase().slice(0, 12));

function wrappedDiff(before: any, after: any): WrappedCount[] {
  const out = new Map<string, WrappedCount>();
  const add = (metric: string, key = "", n = 1) => {
    if (!key && key !== "") return;
    const id = `${metric}\u0000${key}`;
    const cur = out.get(id);
    if (cur) cur[2] += n; else out.set(id, [metric, key, n]);
  };
  const list = (d: any, k: string) => (Array.isArray(d?.[k]) ? d[k] : []);

  // Teams saved
  const oldTeams = new Set(list(before, "teams").map((t: any) => t?.id));
  for (const t of list(after, "teams")) {
    if (!t?.id || oldTeams.has(t.id)) continue;
    add("team_saved");
    for (const p of Array.isArray(t.pokemon) ? t.pokemon : []) {
      if (!p) continue;
      add("team_pokemon", speciesKey(p));
      for (const ty of typeKeys(p)) add("team_type", ty);
    }
  }
  // Box
  const oldBox = new Set(list(before, "box").map((b: any) => b?.instanceId));
  for (const b of list(after, "box")) if (b?.instanceId && !oldBox.has(b.instanceId)) add("box_added", speciesKey(b));

  // Nuzlocke runs
  const oldRuns = new Map<string, any>(list(before, "nuzlockes").map((r: any) => [r?.id, r]));
  for (const r of list(after, "nuzlockes")) {
    if (!r?.id) continue;
    const prev = oldRuns.get(r.id);
    const game = String(r.game || "other").slice(0, 12);
    if (!prev) add("run_started", game);
    if (r.status !== (prev?.status ?? "active")) {
      if (r.status === "won") add("run_won", game);
      if (r.status === "wiped") add("run_wiped", game);
    }
    const badgeGain = (Number(r.badges) || 0) - (Number(prev?.badges) || 0);
    if (badgeGain > 0 && badgeGain <= 16) add("badges", "", badgeGain);
    const oldEnc = new Set((Array.isArray(prev?.encounters) ? prev.encounters : []).map((e: any) => e?.id));
    for (const e of Array.isArray(r.encounters) ? r.encounters : []) if (e?.id && !oldEnc.has(e.id)) add("encounter", String(e.outcome || "").slice(0, 10));
    const oldMons = new Map<string, any>((Array.isArray(prev?.pokemon) ? prev.pokemon : []).map((p: any) => [p?.uid, p]));
    for (const p of Array.isArray(r.pokemon) ? r.pokemon : []) {
      if (!p?.uid) continue;
      const was = oldMons.get(p.uid);
      if (!was) add("caught", speciesKey(p));
      if (p.death && !was?.death) {
        add("death", "");
        add("death_species", speciesKey(p));
        const cause = String(p.death.cause || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 60);
        if (cause) add("death_cause", cause);
      }
    }
  }
  return [...out.values()];
}

async function recordWrapped(userId: number, counts: WrappedCount[]) {
  if (!counts.length) return;
  const total = counts.reduce((n, c) => n + c[2], 0);
  if (total > MAX_WRAPPED_EVENTS) return;
  const { rows } = await db.sql`SELECT wrapped_opt_out FROM users WHERE id = ${userId}`;
  if (!rows[0] || rows[0].wrapped_opt_out) return;
  const year = new Date().getUTCFullYear();
  await db.query(
    `INSERT INTO wrapped_stats (user_id, year, metric, key, count)
     SELECT $1, $2, m, k, c FROM unnest($3::text[], $4::text[], $5::int[]) AS t(m, k, c)
     ON CONFLICT (user_id, year, metric, key) DO UPDATE SET count = wrapped_stats.count + EXCLUDED.count`,
    [userId, year, counts.map(c => c[0]), counts.map(c => c[1]), counts.map(c => c[2])],
  );
}

/** One "active day" per account per day (any signed-in visit). */
async function recordActiveDay(userId: number) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  await db.sql`
    INSERT INTO wrapped_stats (user_id, year, metric, key, count)
    SELECT ${userId}, ${now.getUTCFullYear()}, 'active_day', ${day}, 1
    WHERE NOT EXISTS (SELECT 1 FROM users WHERE id = ${userId} AND wrapped_opt_out)
    ON CONFLICT (user_id, year, metric, key) DO NOTHING`;
}

app.post("/api/me/wrapped", requireAuth, async (req, res) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== "boolean") return res.status(400).json({ error: "Missing setting" });
  try {
    await db.sql`UPDATE users SET wrapped_opt_out = ${!enabled} WHERE id = ${req.session.userId}`;
    if (!enabled) await db.sql`DELETE FROM wrapped_stats WHERE user_id = ${req.session.userId}`;
    res.json({ wrapped: enabled });
  } catch (error) {
    console.error("Wrapped setting error:", error);
    res.status(500).json({ error: "Failed to save the setting" });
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
    const { rows: prevRows } = await db.sql`SELECT data FROM user_data WHERE user_id = ${userId}`;
    const previous = prevRows[0]?.data ?? null;
    if (limitsLive()) {
      const access = await accessFor(userId);
      if (!access.full) {
        const { rows: cur } = await db.sql`
          SELECT COALESCE(jsonb_array_length(data->'teams'), 0) AS teams,
                 COALESCE(jsonb_array_length(data->'nuzlockes'), 0) AS nuzlockes
          FROM user_data WHERE user_id = ${userId}`;
        const before = cur[0] || { teams: 0, nuzlockes: 0 };
        for (const key of ["teams", "nuzlockes"] as const) {
          const count = Array.isArray(data[key]) ? data[key].length : 0;
          const limit = FREE_LIMITS[key];
          // Over the limit is only refused when the count goes up (older accounts keep what they have)
          if (count > limit && count > Number(before[key])) {
            return res.status(403).json({ error: "limit", key, limit, supportUrl: SUPPORT_URL });
          }
        }
      }
    }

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
      await recordWrapped(userId, wrappedDiff(previous, data)).catch(e => console.error("Wrapped record error:", e));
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

// ---------- Ko-fi ----------
// Ko-fi posts every payment here (form field "data" holding JSON). The verification
// token from Ko-fi's API settings proves the message came from Ko-fi.
const MEMBERSHIP_DAYS = 35; // a monthly payment plus a few days' grace
const sameSecret = (a: string, b: string) => {
  const x = createHash("sha256").update(a).digest(), y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
};

app.post("/api/kofi", express.urlencoded({ extended: false, limit: "64kb" }), async (req, res) => {
  const token = process.env.KOFI_VERIFICATION_TOKEN;
  let payload: any;
  try { payload = JSON.parse(String(req.body?.data || "")); } catch { return res.status(400).json({ error: "Bad payload" }); }
  if (!token || !payload?.verification_token || !sameSecret(String(payload.verification_token), token)) {
    return res.status(401).json({ error: "Not verified" });
  }
  const email = String(payload.email || "").trim().toLowerCase().slice(0, 254);
  const txn = String(payload.kofi_transaction_id || "").slice(0, 100);
  const stamp = payload.timestamp ? new Date(payload.timestamp) : new Date();
  const paidAt = isNaN(stamp.getTime()) ? new Date() : stamp;
  const isMembership = !!payload.is_subscription_payment;
  const tier = payload.tier_name ? String(payload.tier_name).slice(0, 100) : null;
  try {
    await db.sql`
      INSERT INTO kofi_payments (transaction_id, email, type, tier, amount, currency, is_membership, paid_at)
      VALUES (${txn || null}, ${email || null}, ${String(payload.type || "").slice(0, 40)}, ${tier},
              ${String(payload.amount || "").slice(0, 20)}, ${String(payload.currency || "").slice(0, 10)}, ${isMembership}, ${paidAt.toISOString()})
      ON CONFLICT (transaction_id) DO NOTHING`;
    if (isMembership && email) {
      const until = new Date(paidAt.getTime() + MEMBERSHIP_DAYS * 24 * 60 * 60 * 1000).toISOString();
      await db.sql`
        INSERT INTO supporters (email, tier, last_payment_at, active_until)
        VALUES (${email}, ${tier}, ${paidAt.toISOString()}, ${until})
        ON CONFLICT (email) DO UPDATE SET
          tier = EXCLUDED.tier,
          last_payment_at = GREATEST(supporters.last_payment_at, EXCLUDED.last_payment_at),
          active_until = GREATEST(supporters.active_until, EXCLUDED.active_until)`;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("Ko-fi webhook error:", error);
    res.status(500).json({ error: "Failed to record payment" }); // Ko-fi retries on failure
  }
});

// Link a Ko-fi email that differs from the account email: we email a 6-digit code
// to that address, so nobody can claim someone else's membership.
const kofiLinkLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 5,
  message: { error: "Too many tries, please try again later." },
  standardHeaders: true, legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});

app.get("/api/me/access", requireAuth, async (req, res) => {
  try { res.json(await accessFor(req.session.userId!)); }
  catch (error) { console.error("Access error:", error); res.status(500).json({ error: "Failed to check access" }); }
});

app.post("/api/me/kofi-link", kofiLinkLimiter, requireAuth, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 254);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address" });
  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) return res.status(500).json({ error: "Email service not configured" });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  try {
    await db.sql`
      UPDATE users SET kofi_pending_email = ${email}, kofi_pending_code = ${hashToken(code)},
        kofi_pending_expires = now() + interval '30 minutes', kofi_pending_tries = 0
      WHERE id = ${req.session.userId}`;
    const { error } = await new Resend(resendKey).emails.send({
      from: "Half Dozen <info@halfdozen.ca>",
      to: [email],
      subject: `${code} is your Half Dozen code`,
      text: `Someone asked to link this Ko-fi email to a Half Dozen account. Your code is ${code}. It lasts 30 minutes. If this wasn't you, ignore this email.`,
      html: `<p>Someone asked to link this Ko-fi email to a Half Dozen account.</p><p>Your code is <strong style="font-size:20px;letter-spacing:3px">${code}</strong></p><p>It lasts 30 minutes. If this wasn't you, ignore this email.</p>`,
    });
    if (error) { console.error("Ko-fi link email error:", error); return res.status(500).json({ error: "Couldn't send the email, please try again" }); }
    res.json({ success: true });
  } catch (error) {
    console.error("Ko-fi link error:", error);
    res.status(500).json({ error: "Something went wrong, please try again" });
  }
});

app.post("/api/me/kofi-link/confirm", authLimiter, requireAuth, async (req, res) => {
  const code = String(req.body?.code || "").replace(/\D/g, "");
  if (code.length !== 6) return res.status(400).json({ error: "Enter the 6-digit code" });
  try {
    const { rows } = await db.sql`
      UPDATE users SET kofi_pending_tries = kofi_pending_tries + 1
      WHERE id = ${req.session.userId} AND kofi_pending_expires > now() AND kofi_pending_tries < 5
      RETURNING kofi_pending_email, kofi_pending_code`;
    if (!rows.length) return res.status(400).json({ error: "That code has expired. Ask for a new one." });
    if (!sameSecret(rows[0].kofi_pending_code, hashToken(code))) return res.status(400).json({ error: "That code isn't right" });
    await db.sql`
      UPDATE users SET kofi_email = kofi_pending_email, kofi_pending_email = NULL, kofi_pending_code = NULL,
        kofi_pending_expires = NULL, kofi_pending_tries = 0
      WHERE id = ${req.session.userId}`;
    res.json(await accessFor(req.session.userId!));
  } catch (error) {
    console.error("Ko-fi confirm error:", error);
    res.status(500).json({ error: "Something went wrong, please try again" });
  }
});

app.post("/api/me/kofi-unlink", requireAuth, async (req, res) => {
  try {
    await db.sql`UPDATE users SET kofi_email = NULL WHERE id = ${req.session.userId}`;
    res.json(await accessFor(req.session.userId!));
  } catch (error) {
    console.error("Ko-fi unlink error:", error);
    res.status(500).json({ error: "Something went wrong, please try again" });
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
      if (result.rows.length > 0) {
        if (userId) await recordWrapped(userId, [["share_created", kind, 1]]).catch(() => {});
        return res.status(201).json({ id });
      }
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

// ---------- Shared Nuzlocke runs: /r/<id> ----------
// The run's owner holds a token (only its hash is stored) so the link can follow the run as it goes.
const MAX_RUN_SHARE_BYTES = 48 * 1024;
const RUN_TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
// Keep in step with the Content-Security-Policy in vercel.json (this page is served by the API).
const PAGE_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://raw.githubusercontent.com https://play.pokemonshowdown.com https://*.google-analytics.com https://*.googletagmanager.com; font-src 'self'; connect-src 'self' https://pokeapi.co https://raw.githubusercontent.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

const runShareUpdateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 600,
  message: { error: "Too many updates, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});

const cleanStr = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const cleanNum = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : undefined);

function cleanRunMon(m: any) {
  if (!m || typeof m !== "object") return null;
  const id = cleanNum(m.id, 1, 99999);
  if (!id) return null;
  return {
    id,
    name: cleanStr(m.name, 40) || "?",
    nickname: cleanStr(m.nickname, 24),
    level: cleanNum(m.level, 1, 100),
    shiny: m.shiny === true ? true : undefined,
    types: Array.isArray(m.types) ? m.types.slice(0, 2).map((t: unknown) => cleanStr(t, 12)).filter(Boolean) : [],
    met: cleanStr(m.met, 60) || "",
    item: cleanStr(m.item, 40),
    death: m.death && typeof m.death === "object"
      ? { cause: cleanStr(m.death.cause, 100) || "", location: cleanStr(m.death.location, 60), level: cleanNum(m.death.level, 1, 100) }
      : undefined,
  };
}

/** Only known fields, with limits, so what is shown and stored is always the expected shape. */
function cleanSharedRun(s: any) {
  if (!s || typeof s !== "object" || s.v !== 1) return null;
  const list = (a: unknown, max: number) => (Array.isArray(a) ? a.slice(0, max).map(cleanRunMon).filter(Boolean) : []);
  const st = s.stats && typeof s.stats === "object" ? s.stats : {};
  return {
    v: 1,
    name: cleanStr(s.name, 60) || "Nuzlocke run",
    game: cleanStr(s.game, 12) || "other",
    gameName: cleanStr(s.gameName, 60) || "",
    status: ["active", "won", "wiped"].includes(s.status) ? s.status : "active",
    badges: cleanNum(s.badges, 0, 16) || 0,
    rules: Array.isArray(s.rules) ? s.rules.slice(0, 8).map((r: unknown) => cleanStr(r, 40)).filter(Boolean) : [],
    createdAt: cleanNum(s.createdAt, 0, 1e14),
    endedAt: cleanNum(s.endedAt, 0, 1e14),
    stats: {
      caught: cleanNum(st.caught, 0, 9999) || 0,
      alive: cleanNum(st.alive, 0, 9999) || 0,
      dead: cleanNum(st.dead, 0, 9999) || 0,
      encounters: cleanNum(st.encounters, 0, 9999) || 0,
    },
    cap: s.cap && typeof s.cap === "object" && cleanNum(s.cap.level, 1, 100)
      ? { label: cleanStr(s.cap.label, 40) || "", level: cleanNum(s.cap.level, 1, 100) }
      : undefined,
    party: list(s.party, 6),
    box: list(s.box, 60),
    dead: list(s.dead, 80),
  };
}

const runShareJson = (body: any) => {
  const snapshot = cleanSharedRun(body?.snapshot);
  if (!snapshot) return null;
  const json = JSON.stringify(snapshot);
  return json.length > MAX_RUN_SHARE_BYTES ? "too-large" : json;
};

app.post("/api/run-share", shareLimiter, async (req, res) => {
  const json = runShareJson(req.body);
  if (!json) return res.status(400).json({ error: "Invalid run data" });
  if (json === "too-large") return res.status(413).json({ error: "This run is too big to share" });
  const token = randomBytes(24).toString("base64url");
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const id = newShareId();
      const result = await db.sql`
        INSERT INTO run_shares (id, user_id, token_hash, data) VALUES (${id}, ${req.session.userId || null}, ${hashToken(token)}, ${json})
        ON CONFLICT (id) DO NOTHING RETURNING id`;
      if (result.rows.length > 0) {
        if (req.session.userId) await recordWrapped(req.session.userId, [["share_created", "run", 1]]).catch(() => {});
        return res.status(201).json({ id, token });
      }
    }
    res.status(500).json({ error: "Could not create a link, please try again" });
  } catch (error) {
    console.error("Create run share error:", error);
    res.status(500).json({ error: "Failed to create the link" });
  }
});

app.put("/api/run-share/:id", runShareUpdateLimiter, async (req, res) => {
  const id = String(req.params.id);
  const token = req.body?.token;
  if (!SHARE_ID_RE.test(id) || typeof token !== "string" || !RUN_TOKEN_RE.test(token)) return res.status(404).json({ error: "Link not found" });
  const json = runShareJson(req.body);
  if (!json) return res.status(400).json({ error: "Invalid run data" });
  if (json === "too-large") return res.status(413).json({ error: "This run is too big to share" });
  try {
    const result = await db.sql`
      UPDATE run_shares SET data = ${json}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id} AND token_hash = ${hashToken(token)} RETURNING id`;
    if (result.rows.length === 0) return res.status(404).json({ error: "Link not found" });
    res.json({ success: true });
  } catch (error) {
    console.error("Update run share error:", error);
    res.status(500).json({ error: "Failed to update the link" });
  }
});

app.delete("/api/run-share/:id", async (req, res) => {
  const id = String(req.params.id);
  const token = req.body?.token;
  if (!SHARE_ID_RE.test(id) || typeof token !== "string" || !RUN_TOKEN_RE.test(token)) return res.status(404).json({ error: "Link not found" });
  try {
    const result = await db.sql`DELETE FROM run_shares WHERE id = ${id} AND token_hash = ${hashToken(token)} RETURNING id`;
    if (result.rows.length === 0) return res.status(404).json({ error: "Link not found" });
    res.json({ success: true });
  } catch (error) {
    console.error("Delete run share error:", error);
    res.status(500).json({ error: "Failed to remove the link" });
  }
});

const loadRunShareRow = async (id: string) => {
  if (!SHARE_ID_RE.test(id)) return null;
  const { rows } = await db.sql`SELECT data, updated_at FROM run_shares WHERE id = ${id}`;
  return rows[0] ? { data: rows[0].data as any, updatedAt: new Date(rows[0].updated_at).getTime() } : null;
};

app.get("/api/run-share/:id", async (req, res) => {
  try {
    const row = await loadRunShareRow(req.params.id);
    if (!row) return res.status(404).json({ error: "This run isn't shared any more" });
    res.json({ snapshot: row.data, updatedAt: row.updatedAt });
  } catch (error) {
    console.error("Load run share error:", error);
    res.status(500).json({ error: "Failed to load the run" });
  }
});

// Preview image for links posted on Discord, Reddit, etc.
let ogFonts: { name: string; data: Buffer; weight: 400 | 700 | 900; style: "normal" }[] | null = null;
async function loadOgFonts() {
  if (ogFonts) return ogFonts;
  const load = async (w: number) => {
    if (!isProd) return fs.readFileSync(path.resolve(__dirname, "..", "public", "fonts", `outfit-${w}.woff`));
    const r = await fetch(`${appUrl()}/fonts/outfit-${w}.woff`);
    if (!r.ok) throw new Error(`font ${w}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };
  ogFonts = await Promise.all(([400, 700, 900] as const).map(async weight => ({ name: "Outfit", data: await load(weight), weight, style: "normal" as const })));
  return ogFonts;
}

async function imageDataUri(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    return `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch { return null; }
}

const SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const RUN_STATUS = {
  active: { label: "In progress", color: "#34d399", bg: "rgba(16,185,129,0.12)" },
  won: { label: "Won", color: "#fcd34d", bg: "rgba(245,158,11,0.12)" },
  wiped: { label: "Wiped", color: "#f87171", bg: "rgba(239,68,68,0.12)" },
} as const;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// Satori element helper: every box is a flex box (Satori requires it for more than one child)
const el = (style: Record<string, any>, children?: any, type = "div", extra: Record<string, any> = {}): any =>
  ({ type, props: { style: type === "div" ? { display: "flex", ...style } : style, children, ...extra } });

async function renderRunOg(run: any): Promise<Buffer> {
  const fonts = await loadOgFonts();
  const party = run.party as any[];
  const dead = (run.dead as any[]).slice(0, 11);
  const [partyArt, deadArt] = await Promise.all([
    Promise.all(party.map(p => imageDataUri(`${SPRITE_BASE}/other/official-artwork/${p.shiny ? "shiny/" : ""}${p.id}.png`))),
    Promise.all(dead.map(p => imageDataUri(`${SPRITE_BASE}/${p.id}.png`))),
  ]);
  const status = RUN_STATUS[run.status as keyof typeof RUN_STATUS] || RUN_STATUS.active;
  const facts = [run.gameName, `${run.badges} badge${run.badges === 1 ? "" : "s"}`, `${run.stats.caught} caught`, `${run.stats.dead} fallen`].filter(Boolean).join("  ·  ");

  const slots = Array.from({ length: 6 }, (_, i) => {
    const p = party[i];
    if (!p) return el({ width: 166, height: 230, borderRadius: 24, border: "2px dashed #1e293b", padding: 10 });
    return el({ width: 166, height: 230, borderRadius: 24, background: "#0f172a", border: "2px solid #1e293b", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 10 }, [
      partyArt[i] ? el({ width: 130, height: 130 }, undefined, "img", { src: partyArt[i], width: 130, height: 130 }) : el({ width: 130, height: 130 }),
      el({ fontSize: 24, fontWeight: 900, marginTop: 10, color: "#ffffff" }, clip(p.nickname || p.name, 11)),
      el({ fontSize: 18, fontWeight: 700, color: "#64748b" }, p.level ? `Lv ${p.level}` : (p.nickname ? clip(p.name, 14) : " ")),
    ]);
  });

  const bottom = dead.length
    ? el({ alignItems: "center", gap: 6 }, [
        el({ fontSize: 22, fontWeight: 900, color: "#f87171", marginRight: 12, letterSpacing: 2 }, "GRAVEYARD"),
        ...deadArt.map(src => (src ? el({ width: 72, height: 72, opacity: 0.55 }, undefined, "img", { src, width: 72, height: 72 }) : el({ width: 0, height: 72 }))),
        run.stats.dead > dead.length ? el({ fontSize: 22, color: "#64748b", marginLeft: 8 }, `+${run.stats.dead - dead.length}`) : null,
      ].filter(Boolean))
    : el({ fontSize: 22, fontWeight: 700, color: "#475569" }, "No one has fallen. Yet.");

  // Content box is sized explicitly (1088 x 534 inside 48/56 px margins) so nothing spills off the image
  const tree = el({ width: 1200, height: 630, background: "#020617", color: "#ffffff", fontFamily: "Outfit" }, [el({ width: 1088, height: 534, margin: "48px 56px", flexDirection: "column" }, [
    el({ justifyContent: "space-between", alignItems: "center" }, [
      el({ fontSize: 22, fontWeight: 900, color: "#818cf8", letterSpacing: 4 }, "HALF DOZEN  ·  NUZLOCKE"),
      el({ fontSize: 20, fontWeight: 900, color: status.color, background: status.bg, border: `2px solid ${status.color}`, borderRadius: 12, padding: "6px 16px", letterSpacing: 2 }, status.label.toUpperCase()),
    ]),
    el({ fontSize: 60, fontWeight: 900, marginTop: 14, lineHeight: 1.1 }, clip(run.name, 34)),
    el({ fontSize: 26, fontWeight: 400, color: "#94a3b8", marginTop: 8 }, facts),
    el({ gap: 18, marginTop: 30 }, slots),
    el({ marginTop: "auto" }, [bottom]),
  ])]);

  const svg = await satori(tree, { width: 1200, height: 630, fonts });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng());
}

app.get("/api/og/run/:id", async (req, res) => {
  try {
    const row = await loadRunShareRow(req.params.id);
    if (!row) return res.redirect(302, "/og-image.png");
    const png = await renderRunOg(row.data);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=86400, stale-while-revalidate=86400");
    res.send(png);
  } catch (error) {
    console.error("Run preview image error:", error);
    res.redirect(302, "/og-image.png");
  }
});

// The page itself: the app's index.html with this run's title, description and preview image.
let viteDev: any = null;
let indexHtmlCache: { html: string; at: number } | null = null;
async function baseIndexHtml(url: string) {
  if (!isProd && viteDev) return viteDev.transformIndexHtml(url, fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8"));
  if (indexHtmlCache && Date.now() - indexHtmlCache.at < 5 * 60 * 1000) return indexHtmlCache.html;
  const r = await fetch(`${appUrl()}/index.html`);
  if (!r.ok) throw new Error(`index.html: ${r.status}`);
  indexHtmlCache = { html: await r.text(), at: Date.now() };
  return indexHtmlCache.html;
}
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const setMeta = (html: string, attr: "property" | "name", key: string, value: string) =>
  html.replace(new RegExp(`(<meta ${attr}="${key.replace(/[.:]/g, "\\$&")}" content=")[^"]*(")`), `$1${escapeAttr(value)}$2`);

app.get("/r/:id", async (req, res, next) => {
  try {
    const row = await loadRunShareRow(req.params.id);
    let html = await baseIndexHtml(req.originalUrl);
    if (row) {
      const run = row.data;
      const url = `${appUrl()}/r/${req.params.id}`;
      const title = `${run.name} | Nuzlocke on Half Dozen`;
      const party = (run.party as any[]).map(p => p.nickname || p.name).join(", ");
      const desc = `${run.gameName ? run.gameName + " Nuzlocke" : "Nuzlocke"}, ${run.status === "won" ? "won" : run.status === "wiped" ? "wiped" : "in progress"}: ${run.badges} badges, ${run.stats.caught} caught, ${run.stats.dead} fallen.${party ? " Party: " + party + "." : ""}`;
      const image = `${appUrl()}/api/og/run/${req.params.id}?v=${row.updatedAt}`;
      html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(title)}</title>`);
      for (const [attr, key, value] of [
        ["name", "description", desc],
        ["property", "og:url", url], ["property", "og:title", title], ["property", "og:description", desc], ["property", "og:image", image],
        ["property", "og:image:alt", `${run.name}: party and graveyard`],
        ["property", "twitter:url", url], ["property", "twitter:title", title], ["property", "twitter:description", desc], ["property", "twitter:image", image],
      ] as const) html = setMeta(html, attr, key, value);
      html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${escapeAttr(url)}">`);
    }
    html = setMeta(html, "name", "robots", "noindex");
    if (isProd) res.setHeader("Content-Security-Policy", PAGE_CSP);
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
    res.status(row ? 200 : 404).type("html").send(html);
  } catch (error) {
    console.error("Run page error:", error);
    next();
  }
});

// ---------- Soul Link: two accounts' runs linked by area ----------
// Each side sends a copy of its run and gets its partner's back in the same call. Pairing by
// area and linked deaths are worked out in the app. Starting a link needs Premium; joining is free.
const MAX_SOUL_BYTES = 64 * 1024;
const SOUL_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SOUL_CODE_RE = /^[A-Z2-9]{6}$/;
const newSoulCode = () => Array.from(randomBytes(6), b => SOUL_CODE_CHARS[b % SOUL_CODE_CHARS.length]).join("");

const soulLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 900, // one sync every few seconds while a run is open
  message: { error: "Too many Soul Link updates, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});
const soulJoinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many tries, please wait a few minutes." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});

function cleanSoulSnapshot(s: any) {
  if (!s || typeof s !== "object" || s.v !== 1) return null;
  const mons = Array.isArray(s.mons) ? s.mons.slice(0, 300).map((m: any) => {
    if (!m || typeof m !== "object" || typeof m.uid !== "string") return null;
    const id = cleanNum(m.id, 1, 99999);
    if (!id) return null;
    return {
      uid: m.uid.slice(0, 40), id,
      name: cleanStr(m.name, 40) || "?",
      nickname: cleanStr(m.nickname, 24),
      level: cleanNum(m.level, 1, 100),
      types: Array.isArray(m.types) ? m.types.slice(0, 2).map((t: unknown) => cleanStr(t, 12)).filter(Boolean) : [],
      inParty: m.inParty === true ? true : undefined,
      death: m.death && typeof m.death === "object" ? { cause: cleanStr(m.death.cause, 140) || "", at: cleanNum(m.death.at, 0, 1e14) } : undefined,
    };
  }).filter(Boolean) : [];
  const encounters = Array.isArray(s.encounters) ? s.encounters.slice(0, 400).map((e: any) => (e && typeof e === "object" && cleanStr(e.area, 60)
    ? { area: cleanStr(e.area, 60), outcome: ["caught", "failed", "missed"].includes(e.outcome) ? e.outcome : "missed", uid: cleanStr(e.uid, 40) }
    : null)).filter(Boolean) : [];
  return {
    v: 1,
    name: cleanStr(s.name, 60) || "Nuzlocke run",
    game: cleanStr(s.game, 12) || "other",
    gameName: cleanStr(s.gameName, 60) || "",
    status: ["active", "won", "wiped"].includes(s.status) ? s.status : "active",
    badges: cleanNum(s.badges, 0, 16) || 0,
    mons, encounters,
  };
}
const soulJson = (body: any) => {
  const snap = cleanSoulSnapshot(body?.snapshot);
  if (!snap) return null;
  const json = JSON.stringify(snap);
  return json.length > MAX_SOUL_BYTES ? "too-large" : json;
};
const trainerName = async (userId: number) => {
  const { rows } = await db.sql`SELECT name FROM users WHERE id = ${userId}`;
  return (rows[0]?.name || "Your partner").slice(0, 40);
};

/** The link as seen by one side: its role, the invite code while waiting, and the partner's copy. */
async function soulView(id: string, userId: number) {
  const { rows } = await db.sql`
    SELECT id, invite_code, host_user_id, guest_user_id, host_data, guest_data, host_updated_at, guest_updated_at
    FROM soul_links WHERE id = ${id} AND (host_user_id = ${userId} OR guest_user_id = ${userId})`;
  const l = rows[0];
  if (!l) return null;
  const role = l.host_user_id === userId ? "host" : "guest";
  const partnerId = role === "host" ? l.guest_user_id : l.host_user_id;
  return {
    id: l.id,
    role,
    code: role === "host" && !l.guest_user_id ? l.invite_code : undefined,
    partner: partnerId ? {
      name: await trainerName(partnerId),
      run: role === "host" ? l.guest_data : l.host_data,
      updatedAt: new Date(role === "host" ? l.guest_updated_at : l.host_updated_at).getTime(),
    } : null,
  };
}

app.post("/api/soul-link", soulJoinLimiter, requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  const json = soulJson(req.body);
  if (!json) return res.status(400).json({ error: "Invalid run data" });
  if (json === "too-large") return res.status(413).json({ error: "This run is too big to link" });
  try {
    if (limitsLive() && !(await accessFor(userId)).full) {
      return res.status(403).json({ error: "premium", supportUrl: SUPPORT_URL });
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = newShareId();
      const code = newSoulCode();
      const result = await db.sql`
        INSERT INTO soul_links (id, invite_code, host_user_id, host_data) VALUES (${id}, ${code}, ${userId}, ${json})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (result.rows.length > 0) return res.status(201).json(await soulView(id, userId));
    }
    res.status(500).json({ error: "Could not start the link, please try again" });
  } catch (error) {
    console.error("Create soul link error:", error);
    res.status(500).json({ error: "Failed to start the Soul Link" });
  }
});

app.post("/api/soul-link/join", soulJoinLimiter, requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  const code = String(req.body?.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!SOUL_CODE_RE.test(code)) return res.status(400).json({ error: "That code doesn't look right. It's 6 letters and numbers." });
  const json = soulJson(req.body);
  if (!json) return res.status(400).json({ error: "Invalid run data" });
  if (json === "too-large") return res.status(413).json({ error: "This run is too big to link" });
  try {
    const result = await db.sql`
      UPDATE soul_links SET guest_user_id = ${userId}, guest_data = ${json}, invite_code = NULL, guest_updated_at = CURRENT_TIMESTAMP
      WHERE invite_code = ${code} AND guest_user_id IS NULL AND host_user_id <> ${userId}
      RETURNING id`;
    if (result.rows.length === 0) return res.status(404).json({ error: "No Soul Link is waiting for that code. Check it with your partner." });
    res.json(await soulView(result.rows[0].id, userId));
  } catch (error) {
    console.error("Join soul link error:", error);
    res.status(500).json({ error: "Failed to join the Soul Link" });
  }
});

// Send this side's run, get the partner's back
app.put("/api/soul-link/:id", soulLimiter, requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  const id = String(req.params.id);
  if (!SHARE_ID_RE.test(id)) return res.status(404).json({ error: "Soul Link not found" });
  const json = soulJson(req.body);
  if (!json) return res.status(400).json({ error: "Invalid run data" });
  if (json === "too-large") return res.status(413).json({ error: "This run is too big to link" });
  try {
    await db.sql`
      UPDATE soul_links SET
        host_data = CASE WHEN host_user_id = ${userId} THEN ${json}::jsonb ELSE host_data END,
        host_updated_at = CASE WHEN host_user_id = ${userId} THEN CURRENT_TIMESTAMP ELSE host_updated_at END,
        guest_data = CASE WHEN guest_user_id = ${userId} THEN ${json}::jsonb ELSE guest_data END,
        guest_updated_at = CASE WHEN guest_user_id = ${userId} THEN CURRENT_TIMESTAMP ELSE guest_updated_at END
      WHERE id = ${id} AND (host_user_id = ${userId} OR guest_user_id = ${userId})`;
    const view = await soulView(id, userId);
    if (!view) return res.status(404).json({ error: "Soul Link not found" });
    res.json(view);
  } catch (error) {
    console.error("Sync soul link error:", error);
    res.status(500).json({ error: "Failed to sync the Soul Link" });
  }
});

// Either trainer can end the link; it ends for both
app.delete("/api/soul-link/:id", requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  try {
    const result = await db.sql`DELETE FROM soul_links WHERE id = ${String(req.params.id)} AND (host_user_id = ${userId} OR guest_user_id = ${userId}) RETURNING id`;
    if (result.rows.length === 0) return res.status(404).json({ error: "Soul Link not found" });
    res.json({ success: true });
  } catch (error) {
    console.error("End soul link error:", error);
    res.status(500).json({ error: "Failed to end the Soul Link" });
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
    database: process.env.POSTGRES_URL ? "configured" : "missing"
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
  if (process.env.NODE_ENV !== "production") {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      viteDev = vite;
      app.use(vite.middlewares);
      console.log("Vite middleware loaded");
    } catch (err) {
      console.error("Failed to load Vite middleware:", err);
    }
  } else {
    app.use(express.static(path.resolve(__dirname, "..", "dist")));
    app.get("/{*splat}", (req, res) => { // Express 5 catch-all syntax
      res.sendFile(path.resolve(__dirname, "..", "dist", "index.html"));
    });
  }

  // On Vercel the platform serves the app and calls the exported handler
  if (process.env.VERCEL) return;

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

export default app;
