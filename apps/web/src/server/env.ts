export const env = {
  databaseUrl: process.env.DATABASE_URL || "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos",
  /** Connections each server keeps open. Every server together must stay under the limit of your database plan. */
  databasePool: Number(process.env.DATABASE_POOL || 10),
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
  maxUploadMb: 25,
  /** Where links in emails point. Never taken from the request, which an attacker could change. */
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  resendKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  /** Any service with an OpenAI-style chat endpoint: Gemini, OpenAI, Groq. Reading is off until a key and a model are set. */
  aiUrl: (process.env.AI_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, ""),
  aiKey: process.env.AI_KEY || "",
  aiModel: process.env.AI_MODEL || "",
  /** Requests one company can make in a day, so a mistake can't run up a bill. */
  aiDaily: Number(process.env.AI_DAILY_LIMIT || 200),
  /** Without a Resend key, emails are saved here instead. */
  emailDir: process.env.EMAIL_DIR || ".data/emails",
  /** How long "forgot password" always takes. */
  answerAfterMs: Number(process.env.ANSWER_AFTER_MS || 1500),
};
