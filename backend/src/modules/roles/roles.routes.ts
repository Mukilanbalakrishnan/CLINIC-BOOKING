import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import {
  authorizePermission,
  getEffectiveUserPermissions,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
} from '../../middleware/permissions';
import { RoleName } from '../../types';
import { recordAuditLog } from '../../utils/audit';
import { ForbiddenError, NotFoundError } from '../../utils/errors';

const permissionItemSchema = z.object({
  module: z.enum(PERMISSION_MODULES),
  action: z.enum(PERMISSION_ACTIONS),
  allowed: z.boolean(),
});

const updatePermissionsSchema = z.object({
  permissions: z.array(permissionItemSchema).min(1),
});

export async function rolesRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate, authorizePermission('roles', 'view')] },
    async (_request, reply) => {
      const rolesRes = await query<{
        id: string;
        name: RoleName;
        description: string;
      }>(`SELECT id, name, description FROM roles ORDER BY name ASC`);

      const permsRes = await query<{
        role_id: string;
        module: string;
        action: string;
        allowed: boolean;
      }>(`SELECT role_id, module, action, allowed FROM role_permissions`);

      const data = rolesRes.rows.map((role) => {
        const matrix: Record<string, Record<string, boolean>> = {};
        for (const mod of PERMISSION_MODULES) {
          matrix[mod] = {};
          for (const act of PERMISSION_ACTIONS) {
            matrix[mod][act] = false;
          }
        }
        for (const p of permsRes.rows) {
          if (p.role_id === role.id) {
            if (!matrix[p.module]) matrix[p.module] = {};
            matrix[p.module][p.action] = p.allowed;
          }
        }
        return {
          ...role,
          permissions: matrix,
        };
      });

      return reply.send({
        success: true,
        data: {
          roles: data,
          modules: PERMISSION_MODULES,
          actions: PERMISSION_ACTIONS,
        },
      });
    }
  );

  fastify.put(
    '/:roleId/permissions',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN'), authorizePermission('roles', 'edit')] },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };
      const body = updatePermissionsSchema.parse(request.body);

      const roleRes = await query<{ id: string; name: RoleName }>(
        `SELECT id, name FROM roles WHERE id = $1 LIMIT 1`,
        [roleId]
      );
      const targetRole = roleRes.rows[0];
      if (!targetRole) throw new NotFoundError('Role not found');

      if (targetRole.name === 'SUPER_ADMIN' && request.user!.role !== 'SUPER_ADMIN') {
        throw new ForbiddenError('Only Super Admin can modify Super Admin permissions');
      }

      await withTransaction(async (client) => {
        const oldRes = await query(
          `SELECT module, action, allowed FROM role_permissions WHERE role_id = $1`,
          [roleId],
          client
        );

        for (const item of body.permissions) {
          await query(
            `INSERT INTO role_permissions (role_id, module, action, allowed)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (role_id, module, action)
             DO UPDATE SET allowed = EXCLUDED.allowed, updated_at = NOW()`,
            [roleId, item.module, item.action, item.allowed],
            client
          );
        }

        await recordAuditLog(
          {
            clinicId: request.user!.clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'roles',
            action: 'ROLE_PERMISSIONS_UPDATED',
            entityType: 'role_permission',
            entityId: roleId,
            details: { roleName: targetRole.name, updatedCount: body.permissions.length },
            oldValues: { count: oldRes.rows.length },
            newValues: { permissions: body.permissions },
            ipAddress: request.ip,
          },
          client
        );
      });

      return reply.send({ success: true, data: { updated: true } });
    }
  );

  fastify.get(
    '/users/:userId/permissions',
    { preHandler: [authenticate, authorizePermission('roles', 'view')] },
    async (request, reply) => {
      const { userId } = request.params as { userId: string };
      const userRes = await query<{ id: string; clinic_id: string | null; role: RoleName; full_name: string }>(
        `SELECT u.id, u.clinic_id, r.name AS role, u.full_name
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1 LIMIT 1`,
        [userId]
      );
      const target = userRes.rows[0];
      if (!target) throw new NotFoundError('User not found');

      if (request.user!.role !== 'SUPER_ADMIN' && target.clinic_id !== request.user!.clinicId) {
        throw new ForbiddenError('Cannot view permissions for user in another clinic');
      }

      const overrides = await query(
        `SELECT module, action, allowed FROM user_permissions WHERE user_id = $1`,
        [userId]
      );
      const effective = await getEffectiveUserPermissions(target.id, target.role);

      return reply.send({
        success: true,
        data: {
          userId: target.id,
          fullName: target.full_name,
          role: target.role,
          overrides: overrides.rows,
          effective,
        },
      });
    }
  );

  fastify.put(
    '/users/:userId/permissions',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN'), authorizePermission('roles', 'edit')] },
    async (request, reply) => {
      const { userId } = request.params as { userId: string };
      const body = updatePermissionsSchema.parse(request.body);

      const userRes = await query<{ id: string; clinic_id: string | null; role: RoleName }>(
        `SELECT u.id, u.clinic_id, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1 LIMIT 1`,
        [userId]
      );
      const target = userRes.rows[0];
      if (!target) throw new NotFoundError('User not found');

      if (request.user!.role !== 'SUPER_ADMIN' && target.clinic_id !== request.user!.clinicId) {
        throw new ForbiddenError('Cannot modify permissions for user in another clinic');
      }

      if (target.role === 'SUPER_ADMIN' && request.user!.role !== 'SUPER_ADMIN') {
        throw new ForbiddenError('Cannot modify Super Admin user permissions');
      }

      await withTransaction(async (client) => {
        const oldOverrides = await query(
          `SELECT module, action, allowed FROM user_permissions WHERE user_id = $1`,
          [userId],
          client
        );

        for (const item of body.permissions) {
          await query(
            `INSERT INTO user_permissions (user_id, module, action, allowed, updated_by_user_id)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, module, action)
             DO UPDATE SET allowed = EXCLUDED.allowed, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
            [userId, item.module, item.action, item.allowed, request.user!.id],
            client
          );
        }

        await recordAuditLog(
          {
            clinicId: target.clinic_id ?? request.user!.clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'roles',
            action: 'USER_PERMISSIONS_UPDATED',
            entityType: 'user_permission',
            entityId: userId,
            oldValues: { overrides: oldOverrides.rows },
            newValues: { permissions: body.permissions },
            ipAddress: request.ip,
          },
          client
        );
      });

      const effective = await getEffectiveUserPermissions(target.id, target.role);
      return reply.send({ success: true, data: { effective } });
    }
  );
}
