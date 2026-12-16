import fs from 'fs';
import path from 'path';
import { pool, withTransaction } from '../config/database';

async function runSeed() {
  const sql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf-8');
  console.log('Running database seed...');
  await withTransaction(async (client) => {
    await client.query(sql);
  });
  console.log('Database seed completed.');
}

runSeed()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await pool.end();
    process.exit(1);
  });
