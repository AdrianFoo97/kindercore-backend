// Empties every table of one test database: `node emptyTestDatabase.mjs <mysql url>`. workerSetup.ts runs it, and waits
// for it, before each test file — as its own process, because a setup file can't wait for a promise before the test file
// loads (the backend compiles as CommonJS, so no top-level await) and a beforeAll would run alongside the file's own.
import mysql from 'mysql2/promise';

const url = process.argv[2];
const dbName = new URL(url).pathname.slice(1);
if (!dbName.endsWith('_test')) {
  console.error(`Refusing to reset database "${dbName}" — test databases must end in "_test".`);
  process.exit(1);
}
const conn = await mysql.createConnection({ uri: url, multipleStatements: true });
try {
  const [rows] = await conn.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", [dbName],
  );
  if (rows.length) {
    await conn.query(`SET FOREIGN_KEY_CHECKS = 0; ${rows.map(r => `DELETE FROM \`${r.name}\`;`).join(' ')} SET FOREIGN_KEY_CHECKS = 1;`);
  }
} finally {
  await conn.end();
}
