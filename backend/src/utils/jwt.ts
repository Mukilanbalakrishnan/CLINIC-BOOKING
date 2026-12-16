import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AuthUser, RoleName } from '../types';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: RoleName;
  clinicId: string | null;
  patientId?: string | null;
  doctorId?: string | null;
}

export interface RefreshTokenPayload {
  sub: string;
  tokenId: string;
  type: 'refresh';
}

export function signAccessToken(user: AuthUser): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    clinicId: user.clinicId,
    patientId: user.patientId ?? null,
    doctorId: user.doctorId ?? null,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(userId: string, tokenId: string): string {
  const payload: RefreshTokenPayload = {
    sub: userId,
    tokenId,
    type: 'refresh',
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AuthUser {
  const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
  return {
    id: decoded.sub,
    email: decoded.email,
    fullName: decoded.fullName,
    role: decoded.role,
    clinicId: decoded.clinicId,
    patientId: decoded.patientId ?? null,
    doctorId: decoded.doctorId ?? null,
  };
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
  if (decoded.type !== 'refresh') {
    throw new Error('Invalid refresh token type');
  }
  return decoded;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
