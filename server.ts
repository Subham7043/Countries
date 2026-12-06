import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8'),
) as { apiKey: string };

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_CRED_FILE = path.resolve(DATA_DIR, 'admin-credential.json');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.trim().length >= 16
    ? process.env.ADMIN_SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const revokedAdminTokens = new Set<string>();
const failedAdminAttempts = new Map<string, { count: number; resetAt: number }>();

interface StoredAdminCredential {
  email: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface AdminTokenPayload {
  role: 'admin';
  email: string;
  jti: string;
  iat: number;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
  adminSession?: AdminTokenPayload;
}

const ALLOWED_BILL_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

async function verifyFirebaseToken(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const idToken = header.slice('Bearer '.length).trim();
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const verifyRes = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const data = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) {
      res.status(401).json({ error: 'Unable to verify user identity.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Please verify your email address before performing this action.' });
      return;
    }

    req.authUser = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch {
    res.status(500).json({ error: 'Failed to verify authentication session.' });
  }
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function readClaimedAdmin(): StoredAdminCredential | null {
  if (!fs.existsSync(ADMIN_CRED_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_CRED_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (parsed.email && parsed.salt && parsed.hash) {
      return parsed as StoredAdminCredential;
    }
    return null;
  } catch {
    return null;
  }
}

function timingSafeTextMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signAdminToken(email: string): { token: string; expiresAt: number } {
  const iat = Date.now();
  const exp = iat + 2 * 60 * 60 * 1000;
  const payload: AdminTokenPayload = {
    role: 'admin',
    email,
    jti: crypto.randomUUID(),
    iat,
    exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt: exp };
}

function verifyAdminToken(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) {
    res.status(401).json({ error: 'Invalid admin session token.' });
    return;
  }
  const [encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeTextMatch(sig, expectedSig)) {
    res.status(401).json({ error: 'Invalid admin session signature.' });
    return;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (payload.role !== 'admin' || !payload.jti || payload.exp <= Date.now()) {
      res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
      return;
    }
    if (revokedAdminTokens.has(payload.jti)) {
      res.status(401).json({ error: 'Admin session has been signed out.' });
      return;
    }
    req.adminSession = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Malformed admin session.' });
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(getGeminiClient()) });
  });

  // Admin Portal Authentication & Management Routes
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envPass = getEnvAdminPasscode();
    if (envPass.length > 0) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    const claimed = readClaimedAdmin();
    if (claimed) {
      res.json({ configured: true, source: 'claimed', claimedEmail: claimed.email });
      return;
    }
    res.json({ configured: false, source: 'unconfigured' });
  });

  app.post('/api/admin/bootstrap', (req: Request, res: Response) => {
    const envPass = getEnvAdminPasscode();
    if (envPass.length > 0 || fs.existsSync(ADMIN_CRED_FILE)) {
      res.status(409).json({ error: 'Admin credentials are already configured. Please sign in.' });
      return;
    }

    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
      res.status(400).json({ error: 'Enter a valid administrator email address.' });
      return;
    }
    if (cleanPassword.length < 8 || cleanPassword.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(cleanPassword, salt, 64).toString('hex');
    const record: StoredAdminCredential = {
      email: cleanEmail,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(ADMIN_CRED_FILE, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
      const session = signAdminToken(cleanEmail);
      res.status(201).json({
        token: session.token,
        admin: { email: cleanEmail, expiresAt: session.expiresAt, source: 'claimed' },
      });
    } catch {
      res.status(409).json({ error: 'Admin setup has already been completed.' });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const rate = failedAdminAttempts.get(clientIp);
    if (rate && rate.resetAt > now && rate.count >= 10) {
      res.status(429).json({ error: 'Too many failed admin login attempts. Please wait 15 minutes.' });
      return;
    }

    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanPassword) {
      res.status(400).json({ error: 'Admin password is required.' });
      return;
    }

    const envPass = getEnvAdminPasscode();
    let authenticatedEmail = '';
    let valid = false;
    let source: 'env' | 'claimed' = 'claimed';

    if (envPass.length > 0) {
      source = 'env';
      valid = timingSafeTextMatch(cleanPassword, envPass);
      authenticatedEmail = cleanEmail || 'admin@friendly.local';
    } else {
      const claimed = readClaimedAdmin();
      if (!claimed) {
        res.status(409).json({ error: 'Admin password has not been claimed yet. Complete first-run setup.' });
        return;
      }
      const emailMatches = !cleanEmail || cleanEmail === claimed.email.toLowerCase();
      const derived = crypto.scryptSync(cleanPassword, claimed.salt, 64);
      const expected = Buffer.from(claimed.hash, 'hex');
      valid = emailMatches && derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
      authenticatedEmail = claimed.email;
    }

    if (!valid) {
      const nextCount = rate && rate.resetAt > now ? rate.count + 1 : 1;
      failedAdminAttempts.set(clientIp, { count: nextCount, resetAt: now + 15 * 60 * 1000 });
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }

    failedAdminAttempts.delete(clientIp);
    const session = signAdminToken(authenticatedEmail);
    res.json({
      token: session.token,
      admin: { email: authenticatedEmail, expiresAt: session.expiresAt, source },
    });
  });

  app.post('/api/admin/logout', verifyAdminToken, (req: AuthedRequest, res: Response) => {
    if (req.adminSession?.jti) {
      revokedAdminTokens.add(req.adminSession.jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', verifyAdminToken, (req: AuthedRequest, res: Response) => {
    try {
      const files = fs
        .readdirSync(UPLOADS_DIR)
        .filter((f) => /^[a-zA-Z0-9_-]+\.(jpg|png|webp|pdf)$/.test(f))
        .map((filename) => {
          const full = path.resolve(UPLOADS_DIR, filename);
          const stat = fs.statSync(full);
          return {
            filename,
            url: `/api/uploads/${filename}`,
            sizeBytes: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

      res.json({
        adminEmail: req.adminSession?.email || '',
        authSource: getEnvAdminPasscode() ? 'env' : 'claimed',
        geminiConfigured: Boolean(getGeminiClient()),
        uploadedFiles: files,
        serverTime: new Date().toISOString(),
      });
    } catch {
      res.status(500).json({ error: 'Unable to load admin overview.' });
    }
  });

  app.delete('/api/admin/uploads/:filename', verifyAdminToken, (req: AuthedRequest, res: Response) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|pdf)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    fs.unlinkSync(resolved);
    res.json({ deleted: rawName });
  });

  // Secure image/PDF upload endpoint for QR codes, avatars, and bill receipts
  app.post('/api/uploads', verifyFirebaseToken, (req: AuthedRequest, res: Response) => {
    try {
      const { fileBase64, mimeType } = req.body as {
        fileBase64?: string;
        mimeType?: string;
      };

      if (!fileBase64 || typeof fileBase64 !== 'string' || !mimeType || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'Missing fileBase64 or mimeType.' });
        return;
      }

      const normalizedMime = mimeType.toLowerCase().trim();
      const ext = MIME_TO_EXT[normalizedMime];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file format. Upload JPG, PNG, WebP, or PDF.' });
        return;
      }

      const cleanedBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleanedBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'File must be between 1 byte and 6 MB.' });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.json({ url: `/api/uploads/${filename}`, filename });
    } catch {
      res.status(500).json({ error: 'Failed to store uploaded file.' });
    }
  });

  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|pdf)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const ext = rawName.split('.').pop() || 'jpg';
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(resolved);
  });

  // AI-powered Bill OCR & Line-Item Extraction using Gemini
  app.post('/api/bills/extract', verifyFirebaseToken, async (req: AuthedRequest, res: Response) => {
    try {
      const { fileBase64, mimeType, notes } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        notes?: string;
      };

      if (!fileBase64 || typeof fileBase64 !== 'string' || !mimeType || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'Please provide a bill image or PDF document.' });
        return;
      }

      const normalizedMime = mimeType.toLowerCase().trim();
      if (!ALLOWED_BILL_MIMES.has(normalizedMime)) {
        res.status(400).json({ error: 'Unsupported bill file type. Use JPG, PNG, WebP, HEIC, or PDF.' });
        return;
      }

      const cleanedBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
      if (cleanedBase64.length > 10 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded bill exceeds the 7 MB size limit.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'AI bill extraction is unavailable because GEMINI_API_KEY is not configured. You can still enter the bill total manually.',
        });
        return;
      }

      const promptText = [
        'Extract billing details from this Indian or international receipt/invoice image or PDF.',
        'Return accurate numeric values in INR (or the bill currency) for totalAmount and taxAmount.',
        'Format billDate as YYYY-MM-DD if visible, otherwise empty string.',
        'List up to 20 individual line items formatted concisely as "Item Name — ₹Amount".',
        notes && typeof notes === 'string' ? `User context note: ${notes.slice(0, 200)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
                data: cleanedBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction:
            'You are a precise financial receipt parser. Never invent amounts not present on the receipt; if a field is unreadable, return 0 for numbers or empty string for text.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              merchantName: {
                type: Type.STRING,
                description: 'Shop, restaurant, or vendor name shown on the bill.',
              },
              billDate: {
                type: Type.STRING,
                description: 'Bill date in YYYY-MM-DD format if readable, else empty string.',
              },
              totalAmount: {
                type: Type.NUMBER,
                description: 'Grand total payable amount on the receipt.',
              },
              taxAmount: {
                type: Type.NUMBER,
                description: 'Total tax / GST amount on the receipt, or 0 if not listed.',
              },
              items: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Individual items formatted as "Item Name — ₹Amount".',
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        merchantName?: string;
        billDate?: string;
        totalAmount?: number;
        taxAmount?: number;
        items?: string[];
      };

      res.json({
        merchantName: String(parsed.merchantName || '').slice(0, 100),
        billDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.billDate || '')) ? String(parsed.billDate) : '',
        totalAmount: Number.isFinite(Number(parsed.totalAmount)) ? Math.max(0, Number(parsed.totalAmount)) : 0,
        taxAmount: Number.isFinite(Number(parsed.taxAmount)) ? Math.max(0, Number(parsed.taxAmount)) : 0,
        items: Array.isArray(parsed.items)
          ? parsed.items.slice(0, 20).map((item) => String(item).slice(0, 120))
          : [],
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to extract bill details.';
      res.status(500).json({
        error: `Bill extraction failed (${message}). Please enter or verify the amount manually.`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FRIENDLY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
