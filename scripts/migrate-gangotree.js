"use strict";

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

async function main() {
  const dbName = String(process.env.DB_NAME || "").trim();
  if (!dbName) {
    throw new Error("DB_NAME is not set. Set DB_NAME=gangotree_ai in .env before running migrations.");
  }
  if (dbName.toLowerCase() === "appointfy") {
    throw new Error("SAFETY BLOCK: Refusing to run Gangotree migrations against legacy 'appointfy' database.");
  }

  const migrationsDir = path.resolve(__dirname, "..", "migrations_gangotree");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql") || f.endsWith(".js"))
    .sort();

  if (files.length === 0) {
    console.log("No Gangotree migration files found.");
    return;
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
    charset: "utf8mb4",
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });

  try {
    for (const file of files) {
      const fullPath = path.join(migrationsDir, file);
      if (file.endsWith(".sql")) {
        const sql = fs.readFileSync(fullPath, "utf8");
        console.log(`Applying ${file} to ${dbName}...`);
        await connection.query(sql);
        console.log(`  OK: ${file}`);
      } else if (file.endsWith(".js")) {
        console.log(`Applying ${file} to ${dbName}...`);
        const mod = require(fullPath);
        if (typeof mod.up === "function") {
          const result = await mod.up(connection, dbName);
          console.log(`  OK: ${file}`, JSON.stringify(result || {}));
        }
      }
    }
    console.log(`All ${files.length} migration(s) applied cleanly to '${dbName}'.`);
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});
