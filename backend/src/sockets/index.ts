import { FastifyInstance } from 'fastify';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { env } from '../config/env';
import { query } from '../config/database';
import { AuthUser } from '../types';
import { verifyAccessToken } from '../utils/jwt';

let ioInstance: SocketIOServer | null = null;

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthUser;
  };
}

export function initSockets(fastify: FastifyInstance): SocketIOServer {
  const io = new SocketIOServer(fastify.server, {
    cors: {
      origin: env.SOCKET_CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  io.use((socket: AuthenticatedSocket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Unauthorized: token required'));
      }

      const user = verifyAccessToken(token);
      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('Unauthorized: invalid token'));
    }
  });

  io.on('connection', async (socket: AuthenticatedSocket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // Automatically subscribe staff to their clinic room and patients to their own room
    if (
      user.clinicId &&
      ['SUPER_ADMIN', 'CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR'].includes(user.role)
    ) {
      await socket.join(`clinic:${user.clinicId}`);
    }

    if (user.role === 'DOCTOR' && user.doctorId) {
      await socket.join(`doctor:${user.doctorId}`);
    }

    if (user.role === 'PATIENT' && user.patientId) {
      await socket.join(`patient:${user.patientId}`);
    }

    socket.on('subscribe:doctor', async (payload: { doctorId?: string }) => {
      if (!payload?.doctorId) return;
      const docRes = await query<{ id: string; clinic_id: string }>(
        'SELECT id, clinic_id FROM doctors WHERE id = $1',
        [payload.doctorId]
      );
      const doc = docRes.rows[0];
      if (!doc) return;

      if (
        user.role === 'SUPER_ADMIN' ||
        (user.clinicId === doc.clinic_id &&
          ['CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR'].includes(user.role))
      ) {
        await socket.join(`doctor:${doc.id}`);
      } else {
        // Patients only receive sanitized queue progress without other patients' PHI
        await socket.join(`doctor_public:${doc.id}`);
      }
    });

    socket.on('subscribe:clinic', async (payload: { clinicId?: string }) => {
      if (!payload?.clinicId) return;
      if (
        user.role === 'SUPER_ADMIN' ||
        (user.clinicId === payload.clinicId &&
          ['CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR'].includes(user.role))
      ) {
        await socket.join(`clinic:${payload.clinicId}`);
      }
    });

    socket.on('subscribe:patient', async (payload: { patientId?: string }) => {
      if (!payload?.patientId) return;
      if (user.role === 'PATIENT' && user.patientId === payload.patientId) {
        await socket.join(`patient:${payload.patientId}`);
      }
    });
  });

  ioInstance = io;
  return io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export interface QueueBroadcastEntry {
  appointmentId: string;
  tokenId: string;
  tokenNumber: string;
  tokenSequence: number;
  queueSequence: number;
  patientId: string;
  patientName: string;
  patientPhone?: string;
  doctorId: string;
  appointmentDate: string;
  bookedAt: string;
  bookedTimeLabel: string;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledAt: string | null;
  scheduledTimeLabel: string | null;
  bookingSource: string;
  status: string;
  queuePosition: number;
  projectedQueuePosition: number;
  isProvisional: boolean;
  isEmergency: boolean;
  emergencyLevel: number;
  checkedInAt: string | null;
  checkedInTimeLabel: string | null;
  isOverdueArrival: boolean;
  estimatedWaitMinMinutes: number;
  estimatedWaitMaxMinutes: number;
  estimatedConsultationAt: string;
  estimatedConsultationStart: string;
  estimatedConsultationEnd: string;
  estimatedWindowLabel: string;
  consultationTypeName: string;
  estimatedDurationMinutes: number;
}

export interface DoctorQueueBroadcastPayload {
  clinicId: string;
  doctorId: string;
  date: string;
  doctorAvailabilityStatus: string;
  currentConsultation: QueueBroadcastEntry | null;
  queue: QueueBroadcastEntry[];
  preArrival: QueueBroadcastEntry[];
  stats: {
    waitingCount: number;
    arrivedCount: number;
    inConsultationCount: number;
    completedCount: number;
  };
  updatedAt: string;
}

export function broadcastQueueUpdate(payload: DoctorQueueBroadcastPayload): void {
  if (!ioInstance) return;

  // Full operational payload only for authorized clinic staff and doctor
  ioInstance.to(`clinic:${payload.clinicId}`).emit('queue:updated', payload);
  ioInstance.to(`doctor:${payload.doctorId}`).emit('queue:updated', payload);

  // Sanitized payload (no patient names, phones, or medical details) for public/patient doctor view
  const sanitizeEntry = (e: QueueBroadcastEntry) => ({
    tokenNumber: e.tokenNumber,
    status: e.status,
    queuePosition: e.queuePosition,
    isEmergency: e.isEmergency,
    estimatedWaitMinMinutes: e.estimatedWaitMinMinutes,
    estimatedWaitMaxMinutes: e.estimatedWaitMaxMinutes,
    estimatedWindowLabel: e.estimatedWindowLabel,
  });

  ioInstance.to(`doctor_public:${payload.doctorId}`).emit('queue:public_updated', {
    doctorId: payload.doctorId,
    date: payload.date,
    doctorAvailabilityStatus: payload.doctorAvailabilityStatus,
    currentToken: payload.currentConsultation
      ? sanitizeEntry(payload.currentConsultation)
      : null,
    queue: payload.queue.map(sanitizeEntry),
    stats: payload.stats,
    updatedAt: payload.updatedAt,
  });

  // Personalized patient updates only to that specific patient's private room
  const allEntries = [
    ...(payload.currentConsultation ? [payload.currentConsultation] : []),
    ...payload.queue,
    ...payload.preArrival,
  ];

  for (const entry of allEntries) {
    ioInstance.to(`patient:${entry.patientId}`).emit('patient:token_updated', {
      appointmentId: entry.appointmentId,
      tokenNumber: entry.tokenNumber,
      tokenSequence: entry.tokenSequence,
      queueSequence: entry.queueSequence,
      doctorId: entry.doctorId,
      appointmentDate: entry.appointmentDate,
      bookedAt: entry.bookedAt,
      bookedTimeLabel: entry.bookedTimeLabel,
      scheduledStartTime: entry.scheduledStartTime,
      scheduledAt: entry.scheduledAt,
      scheduledTimeLabel: entry.scheduledTimeLabel,
      checkedInAt: entry.checkedInAt,
      checkedInTimeLabel: entry.checkedInTimeLabel,
      isOverdueArrival: entry.isOverdueArrival,
      status: entry.status,
      queuePosition: entry.queuePosition,
      projectedQueuePosition: entry.projectedQueuePosition,
      isProvisional: entry.isProvisional,
      estimatedWaitMinMinutes: entry.estimatedWaitMinMinutes,
      estimatedWaitMaxMinutes: entry.estimatedWaitMaxMinutes,
      estimatedConsultationAt: entry.estimatedConsultationAt,
      estimatedConsultationStart: entry.estimatedConsultationStart,
      estimatedConsultationEnd: entry.estimatedConsultationEnd,
      estimatedWindowLabel: entry.estimatedWindowLabel,
      doctorAvailabilityStatus: payload.doctorAvailabilityStatus,
      updatedAt: payload.updatedAt,
    });
  }
}
