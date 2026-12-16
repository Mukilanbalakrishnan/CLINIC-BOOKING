import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { api, getApiErrorMessage } from '../../lib/api';
import { formatClinicTime12h } from '../../lib/date';
import { ErrorState, LoadingState } from './Feedback';
import { Modal } from './Modal';

interface ReceiptPayload {
  receiptNumber: string;
  clinic_name: string;
  clinic_address: string;
  clinic_phone: string;
  patient_name: string;
  patient_phone: string;
  patient_code: string;
  doctor_name: string;
  doctor_specialization: string;
  consultation_type_name: string;
  token_number?: string;
  staff_name?: string;
  appointmentDate: string;
  consultationFee: number;
  discountAmount: number;
  taxAmount: number;
  finalAmount: number;
  amountPaid: number;
  balanceAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  transactionReference?: string | null;
  paidAt: string;
}

export function ReceiptModal({
  receiptOrTxId,
  onClose,
}: {
  receiptOrTxId: string | null;
  onClose: () => void;
}) {
  const receiptQuery = useQuery({
    queryKey: ['receipt-detail', receiptOrTxId],
    enabled: Boolean(receiptOrTxId),
    queryFn: async () =>
      (
        await api.get<{
          data: {
            receipt_number: string;
            issued_at: string;
            payload: ReceiptPayload;
          };
        }>(`/payments/receipts/${receiptOrTxId}`)
      ).data.data,
  });

  const payload = receiptQuery.data?.payload;

  return (
    <Modal
      open={Boolean(receiptOrTxId)}
      onClose={onClose}
      title="Payment Receipt"
      subtitle={receiptQuery.data?.receipt_number || 'Loading receipt...'}
      maxWidth="max-w-lg"
    >
      {receiptQuery.isLoading ? (
        <LoadingState label="Loading receipt..." />
      ) : receiptQuery.isError ? (
        <ErrorState message={getApiErrorMessage(receiptQuery.error)} />
      ) : payload ? (
        <div className="space-y-4 text-xs">
          <div className="border-b border-slate-200 pb-3 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#58377C]">{payload.clinic_name}</h3>
              <p className="text-slate-500">{payload.clinic_address}</p>
              <p className="text-slate-500">Tel: {payload.clinic_phone}</p>
            </div>
            <div className="text-left sm:text-right font-mono">
              <div className="font-semibold text-slate-900">{payload.receiptNumber}</div>
              <div className="text-slate-500">{formatClinicTime12h(payload.paidAt)} IST</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div>
              <div className="text-[10px] uppercase text-slate-500">Patient</div>
              <div className="font-semibold text-slate-900">
                {payload.patient_name} ({payload.patient_code})
              </div>
              <div className="text-slate-600">{payload.patient_phone}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Consultation</div>
              <div className="font-semibold text-slate-900">{payload.doctor_name}</div>
              <div className="text-slate-600">
                {payload.consultation_type_name}
                {payload.token_number ? ` · Token ${payload.token_number}` : ''}
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2 text-slate-600">Consultation / Treatment Fee</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    ₹{Number(payload.consultationFee).toFixed(2)}
                  </td>
                </tr>
                {Number(payload.discountAmount) > 0 && (
                  <tr>
                    <td className="px-3 py-2 text-slate-600">Discount</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">
                      -₹{Number(payload.discountAmount).toFixed(2)}
                    </td>
                  </tr>
                )}
                {Number(payload.taxAmount) > 0 && (
                  <tr>
                    <td className="px-3 py-2 text-slate-600">Tax / GST</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      +₹{Number(payload.taxAmount).toFixed(2)}
                    </td>
                  </tr>
                )}
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-3 py-2 text-slate-900">Total Billable</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    ₹{Number(payload.finalAmount).toFixed(2)}
                  </td>
                </tr>
                <tr className="bg-[#EDE4F7]/70 font-bold text-[#493461]">
                  <td className="px-3 py-2">
                    Amount Paid ({payload.paymentMethod}
                    {payload.transactionReference ? ` · ${payload.transactionReference}` : ''})
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    ₹{Number(payload.amountPaid).toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-600">Remaining Balance</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    ₹{Number(payload.balanceAmount).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500">
            <span>Recorded by: {payload.staff_name || 'Clinic Desk'}</span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#7952A3] text-white font-semibold rounded-xl hover:bg-[#58377C] print:hidden"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Receipt
            </button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
