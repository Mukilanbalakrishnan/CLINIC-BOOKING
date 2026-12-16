import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { query, withTransaction } from '../../config/database';
import { AuthUser } from '../../types';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../utils/errors';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt';
import * as authRepo from './auth.repository';
import { getEffectiveUserPermissions } from '../../middleware/permissions';

function mapUserToAuthUser(row: authRepo.UserWithRoleRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role_name,
    clinicId: row.clinic_id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
  };
}

async function issueTokenPair(user: AuthUser) {
  const tokenId = crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user.id, tokenId);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await authRepo.insertRefreshToken({
    id: tokenId,
    userId: user.id,
    tokenHash: hashToken(refreshToken),
    expiresAt,
  });

  return { accessToken, refreshToken };
}

export async function registerPatient(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  clinicId?: string;
  dateOfBirth?: string;
  gender?: string;
  skinType?: string;
  allergies?: string;
  ipAddress?: string;
}) {
  const existing = await authRepo.findUserByEmail(input.email);
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);

  const created = await withTransaction(async (client) => {
    const clinicId = input.clinicId ?? (await authRepo.getDefaultClinicId(client));
    const roleId = await authRepo.getRoleIdByName('PATIENT', client);

    // Check if phone already belongs to a walk-in patient without a user_id in this clinic
    const existingPatient = await query<{ id: string; user_id: string | null }>(
      `SELECT id, user_id FROM patients WHERE clinic_id = $1 AND phone = $2 LIMIT 1`,
      [clinicId, input.phone],
      client
    );
    if (existingPatient.rows[0]?.user_id) {
      throw new ConflictError('A patient account with this phone number already exists');
    }

    const userRes = await query<{ id: string }>(
      `INSERT INTO users (clinic_id, role_id, email, password_hash, full_name, phone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [clinicId, roleId, input.email.toLowerCase(), passwordHash, input.fullName, input.phone],
      client
    );
    const userId = userRes.rows[0].id;

    let patientId: string;
    if (existingPatient.rows[0]) {
      // Link existing walk-in patient record to the newly registered user
      await query(
        `UPDATE patients
         SET user_id = $1, full_name = $2, email = $3,
             date_of_birth = COALESCE($4, date_of_birth),
             gender = COALESCE($5, gender),
             skin_type = COALESCE($6, skin_type),
             allergies = COALESCE($7, allergies),
             updated_at = NOW()
         WHERE id = $8`,
        [
          userId,
          input.fullName,
          input.email.toLowerCase(),
          input.dateOfBirth ?? null,
          input.gender ?? null,
          input.skinType ?? null,
          input.allergies ?? null,
          existingPatient.rows[0].id,
        ],
        client
      );
      patientId = existingPatient.rows[0].id;
    } else {
      const patientRes = await query<{ id: string }>(
        `INSERT INTO patients (
           clinic_id, user_id, full_name, phone, email, date_of_birth, gender, skin_type, allergies
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          clinicId,
          userId,
          input.fullName,
          input.phone,
          input.email.toLowerCase(),
          input.dateOfBirth ?? null,
          input.gender ?? null,
          input.skinType ?? null,
          input.allergies ?? null,
        ],
        client
      );
      patientId = patientRes.rows[0].id;
    }

    await recordAuditLog(
      {
        clinicId,
        actorUserId: userId,
        actorRole: 'PATIENT',
        action: 'PATIENT_REGISTERED',
        entityType: 'patient',
        entityId: patientId,
        ipAddress: input.ipAddress,
      },
      client
    );

    const authUser: AuthUser = {
      id: userId,
      email: input.email.toLowerCase(),
      fullName: input.fullName,
      role: 'PATIENT',
      clinicId,
      patientId,
      doctorId: null,
    };

    return authUser;
  });

  const tokens = await issueTokenPair(created);
  return { user: created, ...tokens };
}

export async function login(input: { email: string; password: string; ipAddress?: string }) {
  const userRow = await authRepo.findUserByEmail(input.email);
  if (!userRow) {
    throw new UnauthorizedError('Invalid email or password');
  }

  if (!userRow.is_active) {
    throw new ForbiddenError('This account is deactivated. Please contact clinic administration.');
  }

  const valid = await bcrypt.compare(input.password, userRow.password_hash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userRow.id]);

  const authUser = mapUserToAuthUser(userRow);
  authUser.permissions = await getEffectiveUserPermissions(authUser.id, authUser.role);
  const tokens = await issueTokenPair(authUser);

  await recordAuditLog({
    clinicId: authUser.clinicId,
    actorUserId: authUser.id,
    actorRole: authUser.role,
    module: 'auth',
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: authUser.id,
    ipAddress: input.ipAddress,
  });

  return { user: authUser, ...tokens };
}

export async function refresh(rawRefreshToken: string) {
  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const tokenHash = hashToken(rawRefreshToken);

  return withTransaction(async (client) => {
    const stored = await authRepo.findRefreshTokenByHash(tokenHash, client);
    if (!stored) {
      throw new UnauthorizedError('Refresh token not recognized');
    }

    if (stored.revoked_at) {
      // Token reuse detected -> revoke all tokens for safety
      await authRepo.revokeAllUserRefreshTokens(stored.user_id, client);
      throw new UnauthorizedError('Refresh token has already been used or revoked');
    }

    if (new Date(stored.expires_at).getTime() <= Date.now()) {
      throw new UnauthorizedError('Refresh token expired');
    }

    const userRow = await authRepo.findUserById(payload.sub);
    if (!userRow || !userRow.is_active) {
      throw new UnauthorizedError('Account unavailable');
    }

    const authUser = mapUserToAuthUser(userRow);
    const newTokenId = crypto.randomUUID();
    const newAccessToken = signAccessToken(authUser);
    const newRefreshToken = signRefreshToken(authUser.id, newTokenId);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await authRepo.insertRefreshToken(
      {
        id: newTokenId,
        userId: authUser.id,
        tokenHash: hashToken(newRefreshToken),
        expiresAt,
      },
      client
    );
    await authRepo.revokeRefreshToken(stored.id, newTokenId, client);

    return {
      user: authUser,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  });
}

export async function logout(rawRefreshToken: string): Promise<void> {
  const tokenHash = hashToken(rawRefreshToken);
  const stored = await authRepo.findRefreshTokenByHash(tokenHash);
  if (stored && !stored.revoked_at) {
    await authRepo.revokeRefreshToken(stored.id);
  }
}

export async function getCurrentUser(userId: string): Promise<AuthUser> {
  const row = await authRepo.findUserById(userId);
  if (!row) {
    throw new UnauthorizedError('User not found');
  }
  const authUser = mapUserToAuthUser(row);
  authUser.permissions = await getEffectiveUserPermissions(authUser.id, authUser.role);
  return authUser;
}
