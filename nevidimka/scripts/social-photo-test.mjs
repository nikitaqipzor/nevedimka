import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import { socialDestinations } from "@nevidimka/shared-types";
import { publishSocial, SocialPublishError } from "../apps/worker/dist/social-publish.js";

dotenv.config({ path: ".env.x.local", quiet: true });
dotenv.config({ path: ".env.threads.local", quiet: true });
dotenv.config({ path: ".env.instagram.local", quiet: true });
dotenv.config({ quiet: true });

async function main() {
  const [platform, source, confirmation] = process.argv.slice(2);
  if (!["instagram", "threads", "x"].includes(platform) || !source || (confirmation && confirmation !== "--publish")) {
    throw new Error("Usage: npm run social:photo-test -- <instagram|threads|x> <JPEG path for X or HTTPS URL for Meta> [--publish]");
  }
  const destination = socialDestinations(process.env).find((item) => item.platform === platform);
  const image = platform === "x" ? { bytes: await readFile(source) } : { url: source };
  if ("bytes" in image) {
    if (image.bytes.length < 4 || image.bytes.length > 5_000_000 || image.bytes[0] !== 0xff || image.bytes[1] !== 0xd8 || image.bytes[2] !== 0xff) {
      throw new Error("Expected a JPEG test image of up to 5 MB");
    }
  } else {
    const parsed = URL.canParse(source) ? new URL(source) : null;
    if (parsed?.protocol !== "https:" || parsed.username || parsed.password || parsed.hash) throw new Error("Expected an HTTPS photo URL");
  }
  if (!confirmation) {
    console.log(`${platform}: photo input valid; credentials ${destination ? "configured" : "missing"}; nothing published`);
    return;
  }
  if (!destination) throw new Error("Missing publishing credentials for this platform");
  const id = await publishSocial(destination, { text: "Тест публикации фото через Nevidimka.", image });
  console.log(`${platform}: published, ID ${id}`);
}

main().catch((error) => {
  if (error instanceof SocialPublishError) console.error(error.message);
  else if (/^(Usage:|Expected |Missing )/.test(error.message)) console.error(error.message);
  else console.error("Could not read the test input or complete publication");
  process.exitCode = 1;
});
