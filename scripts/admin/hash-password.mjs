// Makes the two values the hosted /admin needs: a salted hash of your password and a random session
// secret. Usage: npm run admin:hash. The password is typed hidden and is never printed or stored.
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { hashPassword } from "../../server/admin/auth.ts";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: process.stdin.isTTY,
});
let muted = false;
rl._writeToOutput = (s) => rl.output.write(muted ? (s.includes("\n") ? "\n" : "") : s);

const password = await new Promise((ok) => {
  process.stdout.write("New admin password (at least 14 characters): ");
  muted = true;
  rl.question("", (answer) => {
    muted = false;
    ok(answer);
  });
});
rl.close();

if (password.length < 14) {
  console.error("Too short. Use at least 14 characters, for example four random words.");
  process.exit(1);
}
console.log(
  "\nIn the Vercel dashboard (Project > Settings > Environment Variables), add these two",
);
console.log("variables for the Production environment only, and mark both Sensitive:\n");
console.log("ADMIN_PASSWORD_HASH");
console.log(`  ${await hashPassword(password)}\n`);
console.log("SESSION_SECRET");
console.log(`  ${randomBytes(32).toString("base64url")}\n`);
console.log("Then add GITHUB_TOKEN, GITHUB_REPO and GITHUB_BRANCH as described in docs/ADMIN.md.");
