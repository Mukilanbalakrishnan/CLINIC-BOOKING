import { DbExecutor, query } from '../../config/database';
import { RoleName } from '../../types';

export interface UserWithRoleRow {
  id: string;
  clinic_id: string | null;
  role_id: string;
  role_name: RoleName;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  patient_id: string | null;
  doctor_id: string | null;
}

export async function findUserByEmail(email: string): Promise<UserWithRoleRow | null> {
  const res = await query<UserWithRoleRow>(
    `SELECT u.id, u.clinic_id, u.role_id, r.name AS role_name, u.email,
            u.password_hash, u.full_name, u.phone, u.is_active,
            p.id AS patient_id, d.id AS doctor_id
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN patients p ON p.user_id = u.id
     LEFT JOIN doctors d ON d.user_id = u.id
     WHERE LOWER(u.email) = LOWER($1)
     LIMIT 1`,
    [email]
  );
  return res.rows[0] ?? null;
}

export async function findUserById(userId: string): Promise<UserWithRoleRow | null> {
  const res = await query<UserWithRoleRow>(
    `SELECT u.id, u.clinic_id, u.role_id, r.name AS role_name, u.email,
            u.password_hash, u.full_name, u.phone, u.is_active,
            p.id AS patient_id, d.id AS doctor_id
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN patients p ON p.user_id = u.id
     LEFT JOIN doctors d ON d.user_id = u.id
     WHERE u.id = $1
     LIMIT 1`,
    [userId]
  );
  return res.rows[0] ?? null;
}

export async function getDefaultClinicId(executor?: DbExecutor): Promise<string> {
  const res = await query<{ id: string }>(
    `SELECT id FROM clinics WHERE is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
    [],
    executor
  );
  if (!res.rows[0]) {
    throw new Error('No active clinic configured');
  }
  return res.rows[0].id;
}

export async function getRoleIdByName(roleName: RoleName, executor?: DbExecutor): Promise<string> {
  const res = await query<{ id: string }>(
    `SELECT id FROM roles WHERE name = $1 LIMIT 1`,
    [roleName],
    executor
  );
  if (!res.rows[0]) {
    throw new Error(`Role ${roleName} not found`);
  }
  return res.rows[0].id;
}

export async function insertRefreshToken(
  params: { id: string; userId: string; tokenHash: string; expiresAt: Date },
  executor?: DbExecutor
): Promise<void> {
  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [params.id, params.userId, params.tokenHash, params.expiresAt],
    executor
  );
}

export async function findRefreshTokenByHash(
  tokenHash: string,
  executor?: DbExecutor
): Promise<{
  id: string;
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
} | null> {
  const res = await query<{
    id: string;
    user_id: string;
    expires_at: Date;
    revoked_at: Date | null;
  }>(
    `SELECT id, user_id, expires_at, revoked_at
     FROM refresh_tokens
     WHERE token_hash = $1
     LIMIT 1`,
    [tokenHash],
    executor
  );
  return res.rows[0] ?? null;
}

export async function revokeRefreshToken(
  tokenId: string,
  replacedByTokenId?: string,
  executor?: DbExecutor
): Promise<void> {
  await query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW(), replaced_by_token_id = COALESCE($2, replaced_by_token_id)
     WHERE id = $1`,
    [tokenId, replacedByTokenId ?? null],
    executor
  );
}

export async function revokeAllUserRefreshTokens(userId: string, executor?: DbExecutor): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
    executor
  );
}
