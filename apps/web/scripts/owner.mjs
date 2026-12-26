/** Creates a login for our own admin screen (/owner), or gives an existing one a new password and phone key.
 *    npm run owner -- name@example.com "Your name"
 *  Uses the local database, or MIGRATION_URL when it is set. */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { connection } from "../src/server/connect.ts";
import { hashPassword, seal } from "../src/server/security.ts";
import { base32, newSecret } from "../src/server/totp.ts";

const [email, name] = process.argv.slice(2);
if (!/^\S+@\S+\.\S+$/.test(email ?? "") || !name) { console.error('Use: npm run owner -- name@example.com "Your name"'); process.exit(1); }
const url = process.env.MIGRATION_URL || "postgres://owner@127.0.0.1:5544/machineos";
const sql = postgres(url, { ...connection(url), max: 1 });
const password = randomBytes(15).toString("base64url"), secret = newSecret(), totp = seal(secret.toString("base64")), password_hash = await hashPassword(password);
const [o] = await sql`insert into owners ${sql({ email: email.toLowerCase(), name, password_hash, totp })} on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash, totp = excluded.totp, totp_step = 0, active = true returning id`;
await sql`delete from owner_sessions where owner_id = ${o.id}`;
await sql.end();
console.log(`\nSign in at /owner\nEmail:     ${email.toLowerCase()}\nPassword:  ${password}\nPhone key: ${base32(secret)}\n\nIn your authenticator app, choose "Enter a setup key" and type the phone key.\nSave the password now. It is not shown again.\n`);
