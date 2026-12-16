import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import {
  authorizePermission,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
} from '../../middleware/permissions';
import { recordAuditLog } from '../../utils/audit';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(150),
  username: z.string().trim().min(3).max(80).optional().or(z.literal('')),
  phone: z.string().trim().min(7).max(30).optional().or(z.literal('')),
  password: z.string().min(8).max(100),
  role: z.enum(['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR']),
  clinicId: z.string().uuid().optional(),
  employeeCode: z.string().trim().max(30).optional().or(z.literal('')),
  department: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(100).optional(),
  notes: z.string().max(500).optional(),
  isActive: z.boolean().optional().default(true),
  permissions: z
    .array(
      z.object({
        module: z.enum(PERMISSION_MODULES),
        action: z.enum(PERMISSION_ACTIONS),
        allowed: z.boolean(),
      })
    )
    .optional(),
});

const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().email().max(150).optional(),
  username: z.string().trim().min(3).max(80).optional(),
  phone: z.string().trim().min(7).max(30).optional().or(z.literal('')),
  role: z.enum(['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR']).optional(),
  clinicId: z.string().uuid().optional(),
  department: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(100).optional(),
  notes: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(100),
});

async function generateEmployeeCode(): Promise<string> {
  const countRes = await query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM staff_profiles`);
  const next = Number(countRes.rows[0]?.cnt ?? 0) + 1;
  return `EMP-${String(next).padStart(4, '0')}`;
}

export async function usersRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate, authorizePermission('staff', 'view')] },
    async (request, reply) => {
      const q = request.query as { role?: string; clinicId?: string; search?: string; isActive?: string };
      const clinicId =
        request.user!.role === 'SUPER_ADMIN'
          ? q.clinicId || null
          : request.user!.clinicId;

      const params: unknown[] = [];
      const conditions: string[] = [`r.name IN ('SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')`];

      if (clinicId) {
        params.push(clinicId);
        conditions.push(`u.clinic_id = $${params.length}`);
      }
      if (q.role) {
        params.push(q.role);
        conditions.push(`r.name = $${params.length}`);
      }
      if (q.isActive === 'true' || q.isActive === 'false') {
        params.push(q.isActive === 'true');
        conditions.push(`u.is_active = $${params.length}`);
      }
      if (q.search && q.search.trim()) {
        params.push(`%${q.search.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(u.full_name ILIKE $${idx} OR u.email ILIKE $${idx} OR COALESCE(u.username, '') ILIKE $${idx} OR COALESCE(sp.employee_code, '') ILIKE $${idx} OR COALESCE(u.phone, '') ILIKE $${idx})`
        );
      }

      const where = `WHERE ${conditions.join(' AND ')}`;
      const res = await query(
        `SELECT u.id, u.clinic_id, c.name AS clinic_name, r.name AS role,
                u.email, u.username, u.full_name, u.phone, u.is_active, u.last_login_at, u.created_at,
                sp.employee_code, sp.department, sp.designation, sp.joined_date, sp.notes,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.created_by_user_id = u.id) AS appointments_created_count,
                (SELECT COUNT(*)::int FROM payment_transactions pt WHERE pt.recorded_by_user_id = u.id) AS payments_recorded_count,
                COALESCE((SELECT SUM(pt.amount_paid) FROM payment_transactions pt WHERE pt.recorded_by_user_id = u.id), 0)::float AS payments_collected_total
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN clinics c ON c.id = u.clinic_id
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         ${where}
         ORDER BY u.created_at DESC`,
        params
      );

      return reply.send({ success: true, data: res.rows });
    }
  );

  fastify.post(
    '/',
    { preHandler: [authenticate, authorizePermission('staff', 'create')] },
    async (request, reply) => {
      const body = createStaffSchema.parse(request.body);

      if (request.user!.role !== 'SUPER_ADMIN' && ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(body.role)) {
        throw new ForbiddenError('Only Super Admin can create administrator accounts');
      }

      const existing = await query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [
        body.email,
      ]);
      if (existing.rowCount && existing.rowCount > 0) {
        throw new ConflictError('A user with this email already exists');
      }

      const username =
        body.username?.trim() ||
        `${body.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '_')}_${Date.now().toString().slice(-4)}`;

      const existingUsername = await query(
        `SELECT id FROM users WHERE LOWER(username) = LOWER($1)`,
        [username]
      );
      if (existingUsername.rowCount && existingUsername.rowCount > 0) {
        throw new ConflictError('Username is already taken');
      }

      const employeeCode = body.employeeCode?.trim() || (await generateEmployeeCode());
      const passwordHash = await bcrypt.hash(body.password, 10);

      const user = await withTransaction(async (client) => {
        const clinicId =
          body.clinicId ||
          request.user!.clinicId ||
          (await query<{ id: string }>('SELECT id FROM clinics WHERE is_active = TRUE LIMIT 1', [], client))
            .rows[0]?.id;
        if (!clinicId) throw new NotFoundError('Clinic not found');

        const roleRes = await query<{ id: string }>(
          'SELECT id FROM roles WHERE name = $1 LIMIT 1',
          [body.role],
          client
        );
        if (!roleRes.rows[0]) throw new NotFoundError('Role not found');

        const inserted = await query(
          `INSERT INTO users (clinic_id, role_id, email, username, password_hash, full_name, phone, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, clinic_id, email, username, full_name, phone, is_active, created_at`,
          [
            clinicId,
            roleRes.rows[0].id,
            body.email.toLowerCase(),
            username.toLowerCase(),
            passwordHash,
            body.fullName,
            body.phone || null,
            body.isActive,
          ],
          client
        );
        const userId = inserted.rows[0].id as string;

        const defaultDept =
          body.role === 'RECEPTIONIST'
            ? 'Front Desk & Queue'
            : body.role === 'DOCTOR'
              ? 'Dermatology & Clinical'
              : 'Administration';
        const defaultDesig =
          body.role === 'RECEPTIONIST'
            ? 'Front-Desk Receptionist'
            : body.role === 'DOCTOR'
              ? 'Consultant Dermatologist'
              : 'Clinic Administrator';

        await query(
          `INSERT INTO staff_profiles (user_id, clinic_id, employee_code, department, designation, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            userId,
            clinicId,
            employeeCode,
            body.department || defaultDept,
            body.designation || defaultDesig,
            body.notes || null,
          ],
          client
        );

        if (body.permissions && body.permissions.length > 0) {
          for (const perm of body.permissions) {
            await query(
              `INSERT INTO user_permissions (user_id, module, action, allowed, updated_by_user_id)
               VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (user_id, module, action) DO UPDATE SET allowed = EXCLUDED.allowed`,
              [userId, perm.module, perm.action, perm.allowed, request.user!.id],
              client
            );
          }
        }

        await recordAuditLog(
          {
            clinicId,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: body.role === 'RECEPTIONIST' ? 'receptionists' : 'staff',
            action: 'STAFF_USER_CREATED',
            entityType: 'user',
            entityId: userId,
            details: { role: body.role, employeeCode, email: body.email.toLowerCase(), username },
            newValues: { ...inserted.rows[0], role: body.role, employeeCode },
            ipAddress: request.ip,
          },
          client
        );

        return {
          ...inserted.rows[0],
          role: body.role,
          employee_code: employeeCode,
          department: body.department || defaultDept,
          designation: body.designation || defaultDesig,
        };
      });

      return reply.status(201).send({ success: true, data: user });
    }
  );

  fastify.patch(
    '/:id',
    { preHandler: [authenticate, authorizePermission('staff', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateStaffSchema.parse(request.body);

      const targetRes = await query<{
        id: string;
        clinic_id: string | null;
        role: string;
        email: string;
        full_name: string;
        phone: string | null;
        is_active: boolean;
      }>(
        `SELECT u.*, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
        [id]
      );
      const target = targetRes.rows[0];
      if (!target) throw new NotFoundError('User not found');

      if (request.user!.role !== 'SUPER_ADMIN') {
        if (['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(target.role) && target.id !== request.user!.id) {
          throw new ForbiddenError('Cannot modify administrator accounts');
        }
        if (target.clinic_id !== request.user!.clinicId) {
          throw new ForbiddenError('Cannot modify user outside your clinic');
        }
        if (body.role && ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(body.role)) {
          throw new ForbiddenError('Cannot promote account to administrator role');
        }
      }

      const updated = await withTransaction(async (client) => {
        let nextRoleId: string | null = null;
        if (body.role) {
          const roleRes = await query<{ id: string }>(
            'SELECT id FROM roles WHERE name = $1 LIMIT 1',
            [body.role],
            client
          );
          nextRoleId = roleRes.rows[0]?.id ?? null;
        }

        const userUpd = await query(
          `UPDATE users
           SET full_name = COALESCE($1, full_name),
               email = COALESCE($2, email),
               username = COALESCE($3, username),
               phone = COALESCE($4, phone),
               role_id = COALESCE($5, role_id),
               clinic_id = COALESCE($6, clinic_id),
               is_active = COALESCE($7, is_active),
               updated_at = NOW()
           WHERE id = $8
           RETURNING id, clinic_id, email, username, full_name, phone, is_active`,
          [
            body.fullName ?? null,
            body.email ? body.email.toLowerCase() : null,
            body.username ? body.username.toLowerCase() : null,
            body.phone === undefined ? null : body.phone || null,
            nextRoleId,
            body.clinicId ?? null,
            body.isActive ?? null,
            id,
          ],
          client
        );

        await query(
          `UPDATE staff_profiles
           SET department = COALESCE($1, department),
               designation = COALESCE($2, designation),
               notes = COALESCE($3, notes),
               clinic_id = COALESCE($4, clinic_id),
               updated_at = NOW()
           WHERE user_id = $5`,
          [body.department ?? null, body.designation ?? null, body.notes ?? null, body.clinicId ?? null, id],
          client
        );

        await recordAuditLog(
          {
            clinicId: target.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'staff',
            action: 'STAFF_USER_UPDATED',
            entityType: 'user',
            entityId: id,
            oldValues: target as unknown as Record<string, unknown>,
            newValues: userUpd.rows[0],
            ipAddress: request.ip,
          },
          client
        );

        return userUpd.rows[0];
      });

      return reply.send({ success: true, data: updated });
    }
  );

  fastify.patch(
    '/:id/status',
    { preHandler: [authenticate, authorizePermission('staff', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateUserStatusSchema.parse(request.body);

      const targetRes = await query<{ id: string; clinic_id: string | null; role: string }>(
        `SELECT u.id, u.clinic_id, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1`,
        [id]
      );
      const target = targetRes.rows[0];
      if (!target) throw new NotFoundError('User not found');

      if (request.user!.role !== 'SUPER_ADMIN') {
        if (['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(target.role)) {
          throw new ForbiddenError('Cannot modify administrator status');
        }
        if (target.clinic_id !== request.user!.clinicId) {
          throw new ForbiddenError('Cannot modify user outside your clinic');
        }
      }

      const updated = await query(
        `UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2
         RETURNING id, clinic_id, email, full_name, is_active`,
        [body.isActive, id]
      );

      await recordAuditLog({
        clinicId: target.clinic_id,
        actorUserId: request.user!.id,
        actorRole: request.user!.role,
        module: 'staff',
        action: 'USER_STATUS_UPDATED',
        entityType: 'user',
        entityId: id,
        details: { isActive: body.isActive },
        ipAddress: request.ip,
      });

      return reply.send({ success: true, data: updated.rows[0] });
    }
  );

  fastify.post(
    '/:id/reset-password',
    { preHandler: [authenticate, authorizePermission('staff', 'edit')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = resetPasswordSchema.parse(request.body);

      const targetRes = await query<{ id: string; clinic_id: string | null; role: string }>(
        `SELECT u.id, u.clinic_id, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
        [id]
      );
      const target = targetRes.rows[0];
      if (!target) throw new NotFoundError('User not found');

      if (
        request.user!.role !== 'SUPER_ADMIN' &&
        (target.clinic_id !== request.user!.clinicId || ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(target.role))
      ) {
        throw new ForbiddenError('Insufficient permissions to reset password for this account');
      }

      const hash = await bcrypt.hash(body.newPassword, 10);
      await withTransaction(async (client) => {
        await query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [hash, id], client);
        await query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [id],
          client
        );
        await recordAuditLog(
          {
            clinicId: target.clinic_id,
            actorUserId: request.user!.id,
            actorRole: request.user!.role,
            module: 'staff',
            action: 'STAFF_PASSWORD_RESET',
            entityType: 'user',
            entityId: id,
            ipAddress: request.ip,
          },
          client
        );
      });

      return reply.send({ success: true, data: { passwordReset: true } });
    }
  );

  fastify.get(
    '/:id/activity',
    { preHandler: [authenticate, authorizeRoles('SUPER_ADMIN', 'CLINIC_ADMIN'), authorizePermission('staff', 'view')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const userRes = await query(
        `SELECT u.id, u.clinic_id, u.full_name, u.email, u.username, u.phone, u.is_active,
                u.last_login_at, u.created_at, r.name AS role,
                sp.employee_code, sp.department, sp.designation
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         WHERE u.id = $1`,
        [id]
      );
      const target = userRes.rows[0];
      if (!target) throw new NotFoundError('Staff member not found');

      if (request.user!.role !== 'SUPER_ADMIN' && target.clinic_id !== request.user!.clinicId) {
        throw new ForbiddenError('Cannot view staff activity outside your clinic');
      }

      const [loginsRes, activityRes, apptsRes, paymentsRes] = await Promise.all([
        query(
          `SELECT id, ip_address, created_at FROM audit_logs
           WHERE actor_user_id = $1 AND action = 'USER_LOGIN'
           ORDER BY created_at DESC LIMIT 20`,
          [id]
        ),
        query(
          `SELECT id, module, action, entity_type, entity_id, details, ip_address, created_at
           FROM audit_logs
           WHERE actor_user_id = $1
           ORDER BY created_at DESC LIMIT 30`,
          [id]
        ),
        query(
          `SELECT a.id, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
                  a.status, a.booking_source, a.fee_amount,
                  p.full_name AS patient_name, d.full_name AS doctor_name, t.token_number, a.created_at
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
           JOIN doctors d ON d.id = a.doctor_id
           LEFT JOIN tokens t ON t.appointment_id = a.id
           WHERE a.created_by_user_id = $1
           ORDER BY a.created_at DESC LIMIT 25`,
          [id]
        ),
        query(
          `SELECT pt.id, pt.amount_paid, pt.payment_method, pt.payment_status,
                  pt.payment_date, p.full_name AS patient_name, r.receipt_number
           FROM payment_transactions pt
           JOIN patients p ON p.id = pt.patient_id
           LEFT JOIN receipts r ON r.payment_transaction_id = pt.id
           WHERE pt.recorded_by_user_id = $1
           ORDER BY pt.payment_date DESC LIMIT 25`,
          [id]
        ),
      ]);

      return reply.send({
        success: true,
        data: {
          staff: target,
          loginHistory: loginsRes.rows,
          recentActivity: activityRes.rows,
          appointmentsCreated: apptsRes.rows,
          paymentsRecorded: paymentsRes.rows,
        },
      });
    }
  );
}
