import 'dotenv/config';
import { getPool } from '../src/db/pool.js';
import { provisionFirstSuperAdmin } from '../src/auth/superAdminBootstrap.js';

const pool = getPool();
try {
  if (!pool) throw Object.assign(new Error('Database is not configured.'), { code: 'DATABASE_NOT_CONFIGURED' });
  await provisionFirstSuperAdmin({
    email: process.env.SUPER_ADMIN_EMAIL,
    confirmation: process.env.SUPER_ADMIN_BOOTSTRAP_CONFIRM,
    pool,
  });
  console.log('The first Super Admin role was assigned to the configured existing MediSeek profile.');
} catch (error) {
  console.error(`Super Admin bootstrap failed (${error.code || error.name || 'UNKNOWN_ERROR'}).`);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
