// One-off setup of the live database: npm run live:setup [-- 8 9]
//
// Creates the Victoria Park grade pods (8 to 12, or the grades given) and a
// first invite code for each, then prints the join links. Safe to run again:
// existing pods are left alone, and a pod only gets a new code when it has no
// usable one. After joining, make yourself an admin with
// `npm run make-admin -- <email> <podId> --live` to manage codes in the app.
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { generateCode, MAX_TAIL_LENGTH } from "../../functions/lib/invites/code.js";
import { initLive } from "./live-admin.mjs";

const SCHOOL = { name: "Victoria Park High School", slug: "victoria-park-high", codeSchool: "VPHS" };
const MAX_USES = 25;
const DAYS = 30;

async function main() {
  const grades = process.argv.slice(2).length ? process.argv.slice(2) : ["8", "9", "10", "11", "12"];
  for (const g of grades) {
    if (!/^(8|9|10|11|12)$/.test(g)) throw new Error(`"${g}" isn't a grade from 8 to 12.`);
  }
  const env = initLive();
  const db = getFirestore();
  const now = Date.now();
  console.log(`Setting up ${env.projectId}\n`);

  for (const grade of grades) {
    const podId = `pod-g${grade}`;
    const codePrefix = `${SCHOOL.codeSchool}-G${grade}`;
    const podRef = db.doc(`pods/${podId}`);
    if ((await podRef.get()).exists) {
      console.log(`${podId}: already exists`);
    } else {
      await podRef.set({
        schoolName: SCHOOL.name,
        podName: `Grade ${grade}`,
        slug: `${SCHOOL.slug}-g${grade}`,
        codePrefix,
        adminUids: [],
        createdAt: Timestamp.fromMillis(now),
      });
      console.log(`${podId}: created`);
    }

    const invites = await db.collection("invites").where("podId", "==", podId).get();
    let usable = invites.docs
      .map((d) => d.data())
      .find((i) => !i.revokedAt && i.expiresAt.toMillis() > now && i.usedCount < i.maxUses);
    if (!usable) {
      let code;
      do {
        code = generateCode(SCHOOL.codeSchool, `G${grade}`, MAX_TAIL_LENGTH);
      } while (!(await db.collection("invites").where("code", "==", code).limit(1).get()).empty);
      usable = {
        code,
        podId,
        type: "pod",
        // No admin exists yet: this marks codes made by this script in the join records.
        createdBy: "live-setup",
        maxUses: MAX_USES,
        usedCount: 0,
        createdAt: Timestamp.fromMillis(now),
        expiresAt: Timestamp.fromMillis(now + DAYS * 86_400_000),
        revokedAt: null,
        pinnedPhone: null,
      };
      await db.collection("invites").add(usable);
    }
    const expires = usable.expiresAt.toDate().toLocaleDateString("en-ZA", { day: "numeric", month: "long" });
    console.log(
      `  ${usable.code}  ${env.siteUrl}/join/${usable.code}  (${usable.maxUses - usable.usedCount} uses left, until ${expires})`,
    );
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
