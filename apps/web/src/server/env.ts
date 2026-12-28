const vercel = !!process.env.VERCEL;
export const env = {
  /** Many small servers that come and go, instead of one that stays on. */
  vercel,
  /** Vercel sends this with its hourly call. Without it, reminders never go out by themselves there. */
  cronSecret: process.env.CRON_SECRET || "",
  databaseUrl: process.env.DATABASE_URL || "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos",
  /** Connections each server keeps open. Every server together must stay under the limit of your database plan. */
  databasePool: Number(process.env.DATABASE_POOL || (vercel ? 3 : 10)),
  /** Seconds before an unused connection is closed on Vercel, where all servers share about 15. */
  idleSeconds: 5,
  /** Files go to a private Supabase bucket when both are set, else into storageDir. */
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/$/, ""),
  supabaseKey: process.env.SUPABASE_SECRET_KEY || "",
  bucket: process.env.SUPABASE_BUCKET || "machineos",
  storageDir: process.env.STORAGE_DIR || ".data/files",
  /** 32 random bytes, base64. Encrypts WhatsApp tokens at rest. */
  tokenKey: process.env.TOKEN_KEY || "",
  /** Meta app > App settings > Basic > App secret. */
  metaAppSecret: process.env.META_APP_SECRET || "",
  /** Any random string. Type the same one into Meta's webhook form. */
  metaVerifyToken: process.env.META_VERIFY_TOKEN || "",
  graphVersion: process.env.GRAPH_VERSION || "v27.0",
  /** Vercel refuses anything over 4.5 MB before it reaches this app. */
  maxUploadMb: vercel ? 4 : 25,
  /** Where links in emails point. Never taken from the request, which an attacker could change. */
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  resendKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  /** OpenRouter, or any service with an OpenAI-style chat endpoint. Reading is off until a key is set. */
  aiUrl: (process.env.AI_URL || "https://openrouter.ai/api/v1").replace(/\/$/, ""),
  aiKey: process.env.AI_KEY || "",
  aiModel: process.env.AI_MODEL || "anthropic/claude-haiku-5.5",
  /** Requests one company can make in a day, so a mistake can't run up a bill. */
  aiDaily: Number(process.env.AI_DAILY_LIMIT || 200),
  /** Without a Resend key, emails are saved here instead. */
  emailDir: process.env.EMAIL_DIR || ".data/emails",
  /** How long "forgot password" always takes. */
  answerAfterMs: Number(process.env.ANSWER_AFTER_MS || 1500),
};
