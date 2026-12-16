import { env } from '../../config/env';
import { query } from '../../config/database';

export type NotificationType =
  | 'APPOINTMENT_CONFIRMATION'
  | 'APPOINTMENT_CANCELLATION'
  | 'APPOINTMENT_RESCHEDULED'
  | 'QUEUE_APPROACHING'
  | 'CONSULTATION_DELAY'
  | 'APPOINTMENT_REMINDER'
  | 'DOCTOR_UNAVAILABLE';

export type NotificationChannel = 'WHATSAPP' | 'SMS' | 'IN_APP';

interface DispatchInput {
  clinicId: string;
  patientId?: string | null;
  appointmentId?: string | null;
  type: NotificationType;
  channel: NotificationChannel;
  recipient: string;
  subject?: string;
  message: string;
}

interface ProviderResult {
  status: 'SENT' | 'FAILED' | 'SKIPPED_UNCONFIGURED';
  providerName: string;
  providerMessageId?: string;
  errorMessage?: string;
}

async function sendViaConfiguredProvider(
  channel: NotificationChannel,
  recipient: string,
  message: string
): Promise<ProviderResult> {
  if (channel === 'IN_APP') {
    return {
      status: 'SENT',
      providerName: 'internal_in_app',
      providerMessageId: `inapp_${Date.now()}`,
    };
  }

  if (env.NOTIFICATION_PROVIDER === 'none') {
    return {
      status: 'SKIPPED_UNCONFIGURED',
      providerName: 'none',
      errorMessage: 'Notification provider is not configured (NOTIFICATION_PROVIDER=none).',
    };
  }

  if (channel === 'WHATSAPP' || env.NOTIFICATION_PROVIDER === 'whatsapp_cloud') {
    if (!env.WHATSAPP_API_URL || !env.WHATSAPP_API_TOKEN) {
      return {
        status: 'SKIPPED_UNCONFIGURED',
        providerName: 'whatsapp_cloud',
        errorMessage: 'WhatsApp credentials (WHATSAPP_API_URL / WHATSAPP_API_TOKEN) are missing.',
      };
    }

    try {
      const response = await fetch(env.WHATSAPP_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { body: message },
        }),
      });
      if (!response.ok) {
        const text = await response.text();
        return {
          status: 'FAILED',
          providerName: 'whatsapp_cloud',
          errorMessage: `WhatsApp API error ${response.status}: ${text.slice(0, 300)}`,
        };
      }
      const data = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
      };
      return {
        status: 'SENT',
        providerName: 'whatsapp_cloud',
        providerMessageId: data.messages?.[0]?.id,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        providerName: 'whatsapp_cloud',
        errorMessage: err instanceof Error ? err.message : 'Unknown WhatsApp delivery error',
      };
    }
  }

  if (channel === 'SMS' || env.NOTIFICATION_PROVIDER === 'twilio_sms') {
    if (!env.SMS_API_KEY) {
      return {
        status: 'SKIPPED_UNCONFIGURED',
        providerName: 'twilio_sms',
        errorMessage: 'SMS provider credentials (SMS_API_KEY) are missing.',
      };
    }
    // Integration hook: ready for Twilio/SMS gateway endpoint when credentials are provided
    return {
      status: 'SKIPPED_UNCONFIGURED',
      providerName: 'twilio_sms',
      errorMessage: 'SMS gateway account SID / endpoint not configured.',
    };
  }

  return {
    status: 'SKIPPED_UNCONFIGURED',
    providerName: env.NOTIFICATION_PROVIDER,
    errorMessage: 'Channel/provider combination not configured.',
  };
}

export async function dispatchNotification(input: DispatchInput) {
  const settingsRes = await query<{
    notifications_enabled: boolean;
    whatsapp_enabled: boolean;
    sms_enabled: boolean;
  }>(
    `SELECT notifications_enabled, whatsapp_enabled, sms_enabled
     FROM clinic_settings WHERE clinic_id = $1 LIMIT 1`,
    [input.clinicId]
  );
  const settings = settingsRes.rows[0];

  let result: ProviderResult;
  if (settings && !settings.notifications_enabled && input.channel !== 'IN_APP') {
    result = {
      status: 'SKIPPED_UNCONFIGURED',
      providerName: 'clinic_disabled',
      errorMessage: 'External notifications disabled in clinic settings.',
    };
  } else {
    result = await sendViaConfiguredProvider(input.channel, input.recipient, input.message);
  }

  const inserted = await query(
    `INSERT INTO notifications (
       clinic_id, patient_id, appointment_id, notification_type, channel,
       recipient, subject, message, status, attempts, provider_name,
       provider_message_id, error_message, sent_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10, $11, $12, $13)
     RETURNING *`,
    [
      input.clinicId,
      input.patientId ?? null,
      input.appointmentId ?? null,
      input.type,
      input.channel,
      input.recipient,
      input.subject ?? null,
      input.message,
      result.status,
      result.providerName,
      result.providerMessageId ?? null,
      result.errorMessage ?? null,
      result.status === 'SENT' ? new Date() : null,
    ]
  );

  return inserted.rows[0];
}
