import { pathToFileURL } from "node:url";
import { createPool } from "./client.js";
import { loadGameContent } from "./contentLoader.js";
import { seedGameContent } from "./seed.js";

/**
 * Truncates all Krillion game tables (preserving schema_migrations) and
 * optionally re-seeds content/game.json when passed `--seed`.
 * Refuses to run when NODE_ENV === 'production' unless `--force` is provided.
 */
async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const force = args.has("--force");
  const shouldSeed = args.has("--seed");

  if (process.env.NODE_ENV === "production" && !force) {
    throw new Error(
      "Refusing to run db:reset in production without --force flag."
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is required.");
  }

  const pool = createPool(databaseUrl);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`
      TRUNCATE TABLE
        game_state_snapshots,
        round_scores,
        verification_jobs,
        verdicts,
        submissions,
        rounds,
        players,
        answer_aliases,
        answers,
        questions,
        games
      CASCADE
    `);
    await client.query("COMMIT");
    console.log("[db:reset] Truncated all Krillion tables.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  try {
    if (shouldSeed) {
      const content = await loadGameContent();
      const summary = await seedGameContent(pool, content);
      console.log(
        `[db:reset] Re-seeded game "${summary.gameId}": ${summary.questions} question(s), ${summary.answers} answer(s), ${summary.aliases} alias(es).`
      );
    }
  } finally {
    await pool.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((err: unknown) => {
    console.error("[db:reset] Failed:", err);
    process.exitCode = 1;
  });
}
