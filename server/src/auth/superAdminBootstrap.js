export async function provisionFirstSuperAdmin({ email, confirmation, pool }) {
  if (!email || typeof email !== 'string' || email.trim().length > 254) {
    throw Object.assign(new Error('An existing account email is required.'), { code: 'BOOTSTRAP_EMAIL_REQUIRED' });
  }
  if (confirmation !== 'I_CONFIRM_FIRST_ADMIN') {
    throw Object.assign(new Error('Explicit first-admin confirmation is required.'), { code: 'BOOTSTRAP_CONFIRMATION_REQUIRED' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [721941]);
    const admins = await client.query("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1 FOR UPDATE");
    if (admins.rows.length) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('An administrator already exists.'), { code: 'ADMIN_ALREADY_BOOTSTRAPPED' });
    }
    const result = await client.query(
      `UPDATE users SET role = 'ADMIN', updated_at = NOW()
        WHERE LOWER(email) = $1 RETURNING id, role, account_status AS "accountStatus"`,
      [email.trim().toLowerCase()],
    );
    if (!result.rows[0]) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('An existing MediSeek account with that email was not found.'), { code: 'PROFILE_NOT_FOUND' });
    }
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    client.release();
  }
}
