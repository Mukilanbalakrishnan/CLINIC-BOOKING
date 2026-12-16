import { FastifyInstance } from 'fastify';
import { query } from '../../config/database';
import { authenticate } from '../../middleware/auth';
import { authorizePermission } from '../../middleware/permissions';

export async function auditLogsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate, authorizePermission('audit_logs', 'view')] },
    async (request, reply) => {
      const q = request.query as {
        module?: string;
        action?: string;
        actorUserId?: string;
        actorRole?: string;
        from?: string;
        to?: string;
        search?: string;
        page?: string;
        limit?: string;
      };

      const page = Math.max(1, Number(q.page || 1));
      const limit = Math.min(100, Math.max(1, Number(q.limit || 25)));
      const offset = (page - 1) * limit;

      const params: unknown[] = [];
      const conditions: string[] = [];

      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
        params.push(request.user!.clinicId);
        conditions.push(`al.clinic_id = $${params.length}`);
      }
      if (q.module) {
        params.push(q.module);
        conditions.push(`al.module = $${params.length}`);
      }
      if (q.action) {
        params.push(q.action);
        conditions.push(`al.action = $${params.length}`);
      }
      if (q.actorUserId) {
        params.push(q.actorUserId);
        conditions.push(`al.actor_user_id = $${params.length}`);
      }
      if (q.actorRole) {
        params.push(q.actorRole);
        conditions.push(`al.actor_role = $${params.length}`);
      }
      if (q.from) {
        params.push(q.from);
        conditions.push(`(al.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
      }
      if (q.to) {
        params.push(q.to);
        conditions.push(`(al.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
      }
      if (q.search && q.search.trim()) {
        params.push(`%${q.search.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(al.action ILIKE $${idx} OR al.entity_type ILIKE $${idx} OR COALESCE(u.full_name, '') ILIKE $${idx} OR COALESCE(al.module, '') ILIKE $${idx})`
        );
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRes = await query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         ${where}`,
        params
      );

      params.push(limit, offset);
      const listRes = await query(
        `SELECT al.id, al.clinic_id, al.actor_user_id, al.actor_role, al.module,
                al.action, al.entity_type, al.entity_id, al.details,
                al.old_values, al.new_values, al.ip_address, al.created_at,
                u.full_name AS actor_name, u.email AS actor_email
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         ${where}
         ORDER BY al.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return reply.send({
        success: true,
        data: listRes.rows,
        meta: {
          page,
          limit,
          total: Number(countRes.rows[0]?.total || 0),
        },
      });
    }
  );
}
