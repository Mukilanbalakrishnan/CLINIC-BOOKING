import { FastifyReply, FastifyRequest } from 'fastify';
import { query } from '../config/database';
import { RoleName } from '../types';
import { ForbiddenError } from '../utils/errors';
import { authenticate } from './auth';

export const PERMISSION_MODULES = [
  'dashboard',
  'doctors',
  'staff',
  'receptionists',
  'patients',
  'treatments',
  'schedules',
  'appointments',
  'payments',
  'revenue',
  'analytics',
  'exports',
  'notifications',
  'settings',
  'roles',
  'audit_logs',
] as const;

export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'export',
  'approve',
  'manage_payments',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];
export type PermissionsMap = Record<string, Record<string, boolean>>;

export async function getEffectiveUserPermissions(
  userId: string,
  roleName: RoleName
): Promise<PermissionsMap> {
  const roleRows = await query<{ module: string; action: string; allowed: boolean }>(
    `SELECT rp.module, rp.action, rp.allowed
     FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     WHERE r.name = $1`,
    [roleName]
  );

  const userRows = await query<{ module: string; action: string; allowed: boolean }>(
    `SELECT module, action, allowed
     FROM user_permissions
     WHERE user_id = $1`,
    [userId]
  );

  const map: PermissionsMap = {};
  for (const mod of PERMISSION_MODULES) {
    map[mod] = {};
    for (const act of PERMISSION_ACTIONS) {
      map[mod][act] = roleName === 'SUPER_ADMIN';
    }
  }

  for (const r of roleRows.rows) {
    if (!map[r.module]) map[r.module] = {};
    map[r.module][r.action] = r.allowed;
  }

  for (const u of userRows.rows) {
    if (!map[u.module]) map[u.module] = {};
    map[u.module][u.action] = u.allowed;
  }

  return map;
}

export async function hasUserPermission(
  userId: string,
  roleName: RoleName,
  module: PermissionModule,
  action: PermissionAction
): Promise<boolean> {
  if (roleName === 'SUPER_ADMIN') return true;

  const userOverride = await query<{ allowed: boolean }>(
    `SELECT allowed FROM user_permissions
     WHERE user_id = $1 AND module = $2 AND action = $3 LIMIT 1`,
    [userId, module, action]
  );
  if (userOverride.rows[0]) {
    return userOverride.rows[0].allowed;
  }

  const rolePerm = await query<{ allowed: boolean }>(
    `SELECT rp.allowed
     FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     WHERE r.name = $1 AND rp.module = $2 AND rp.action = $3
     LIMIT 1`,
    [roleName, module, action]
  );
  return Boolean(rolePerm.rows[0]?.allowed);
}

export function authorizePermission(module: PermissionModule, action: PermissionAction) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      await authenticate(request);
    }
    const u = request.user!;
    const allowed = await hasUserPermission(u.id, u.role, module, action);
    if (!allowed) {
      throw new ForbiddenError(`Permission denied: requires ${module}:${action}`);
    }
  };
}
