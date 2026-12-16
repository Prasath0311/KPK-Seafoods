require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env") });
const { connectDB, disconnectDB } = require("../config/db");
const { resetStorefrontToDefaults, seedIfEmpty } = require("./seedRunner");

async function main() {
  await connectDB();
  await resetStorefrontToDefaults();
  await seedIfEmpty();
  console.log("[Seed] MarinaMarket database seeded successfully.");
  await disconnectDB();
}

main().catch((err) => {
  console.error("[Seed] Error:", err);
  process.exit(1);
});
