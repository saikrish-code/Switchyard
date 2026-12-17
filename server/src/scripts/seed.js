import { config as loadDotenv } from 'dotenv';
import { loadEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../db/connect.js';
import { DEMO_EMAIL, seedDemo } from '../seed/demoData.js';

// `npm run seed`: fills the configured database with demo data. Development only.
loadDotenv({ quiet: true });
const config = loadEnv();

try {
  await connectDb(config.mongodbUri);
  const result = await seedDemo({ config });

  const lines = [
    `Seeded "${result.project.name}" with ${result.flagKeys.length} flags.`,
    '',
    `  Sign in:  ${DEMO_EMAIL} / ${result.password}`,
    // Shown once, like the API does: only the hash is stored.
    ...result.environments.map(({ key, sdkKey }) => `  ${key} SDK key:  ${sdkKey}`),
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
} catch (err) {
  console.error(`Seeding failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
