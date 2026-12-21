// @ts-expect-error -- plain JS module shared with `npm run dev`
import { seedEmulator } from "../scripts/seed-emulator.mjs";

export default async function globalSetup() {
  await seedEmulator();
}
