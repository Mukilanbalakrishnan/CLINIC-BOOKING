import { Printer, X } from 'lucide-react';

export interface MedicationRow {
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionData {
  diagnosis: string;
  complaints: string;
  vitalsOrSkinExam: string;
  medications: MedicationRow[];
  careInstructions: string;
  followUpAfter: string;
}

export interface PrintablePrescriptionPayload {
  clinicName: string;
  clinicAddress?: string;
  clinicPhone?: string;
  doctorName: string;
  doctorQualification?: string;
  doctorSpecialization?: string;
  doctorRegNo?: string | null;
  patientName: string;
  patientCode?: string | null;
  patientPhone?: string;
  patientGender?: string | null;
  appointmentDate: string;
  tokenNumber: string;
  consultationTypeName: string;
  prescription: PrescriptionData;
  clinicalNotes?: string | null;
}

export function PrescriptionPrintModal({
  open,
  onClose,
  data,
}: {
  open: boolean;
  onClose: () => void;
  data: PrintablePrescriptionPayload | null;
}) {
  if (!open || !data) return null;

  const meds = (data.prescription.medications || []).filter((m) => m.medicineName.trim());

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[94dvh] flex flex-col overflow-hidden print-only-sheet">
        {/* Modal Toolbar (Hidden when printing) */}
        <div className="no-print px-4 sm:px-6 py-3.5 border-b border-[#E5DDED] bg-[#FAF7FE] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#292333]">
              Prescription Preview — {data.tokenNumber}
            </div>
            <div className="text-xs text-[#71677D]">
              Review formatting below and click Print / Save PDF to hand to the patient.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#7952A3] rounded-xl hover:bg-[#58377C]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E5DDED] text-[#51475E] hover:bg-white"
              aria-label="Close prescription preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Standard A4 Clinical Letterhead Sheet */}
        <div className="p-4 sm:p-10 overflow-y-auto flex-1 bg-white text-slate-900 space-y-6">
          {/* Clinic & Doctor Header */}
          <div className="border-b-2 border-[#7952A3] pb-5 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xl font-bold text-[#292333] tracking-tight">
                {data.clinicName}
              </div>
              {data.clinicAddress && (
                <div className="text-xs text-slate-600 mt-0.5">{data.clinicAddress}</div>
              )}
              {data.clinicPhone && (
                <div className="text-xs text-slate-600 font-mono mt-0.5">
                  Tel: {data.clinicPhone}
                </div>
              )}
            </div>
            <div className="text-left sm:text-right">
              <div className="text-base font-bold text-slate-900">{data.doctorName}</div>
              {data.doctorQualification && (
                <div className="text-xs font-medium text-slate-700">{data.doctorQualification}</div>
              )}
              {data.doctorSpecialization && (
                <div className="text-xs text-[#7952A3] font-medium">
                  {data.doctorSpecialization}
                </div>
              )}
              {data.doctorRegNo && (
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Reg. No: {data.doctorRegNo}
                </div>
              )}
            </div>
          </div>

          {/* Patient & Token Identification Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF7FE] border border-[#E5DDED] rounded-xl p-3.5 text-xs">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Patient Name</div>
              <div className="font-bold text-slate-900 mt-0.5">{data.patientName}</div>
              {data.patientCode && (
                <div className="font-mono text-[11px] text-slate-500">{data.patientCode}</div>
              )}
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Phone / Gender</div>
              <div className="font-medium text-slate-800 mt-0.5">
                {data.patientPhone || '—'}
                {data.patientGender ? ` · ${data.patientGender}` : ''}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Visit Date</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {data.appointmentDate}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Token & Visit</div>
              <div className="font-mono font-bold text-[#7952A3] mt-0.5">
                {data.tokenNumber}{' '}
                <span className="font-sans font-normal text-slate-600">
                  ({data.consultationTypeName})
                </span>
              </div>
            </div>
          </div>

          {/* Clinical Notes / Complaints / Diagnosis */}
          {(data.prescription.complaints ||
            data.prescription.vitalsOrSkinExam ||
            data.prescription.diagnosis) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs border border-slate-200 rounded-xl p-4">
              {data.prescription.complaints && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Chief Complaints
                  </div>
                  <p className="text-slate-800 mt-1 whitespace-pre-wrap">
                    {data.prescription.complaints}
                  </p>
                </div>
              )}
              {data.prescription.vitalsOrSkinExam && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Clinical Findings
                  </div>
                  <p className="text-slate-800 mt-1 whitespace-pre-wrap">
                    {data.prescription.vitalsOrSkinExam}
                  </p>
                </div>
              )}
              {data.prescription.diagnosis && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7952A3]">
                    Diagnosis
                  </div>
                  <p className="font-semibold text-slate-900 mt-1 whitespace-pre-wrap">
                    {data.prescription.diagnosis}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Rx Medications Section */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-1.5">
              <span className="text-2xl font-serif font-bold text-[#7952A3] leading-none">℞</span>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Prescribed Medications & Formulations
              </span>
            </div>

            {meds.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                {data.clinicalNotes || 'No medications listed for this visit.'}
              </p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-2 w-8">#</th>
                    <th className="py-2 pr-3">Medicine / Product</th>
                    <th className="py-2 pr-3">Dose</th>
                    <th className="py-2 pr-3">Frequency</th>
                    <th className="py-2 pr-3">Duration</th>
                    <th className="py-2">Instructions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {meds.map((med, idx) => (
                    <tr key={`${med.medicineName}-${idx}`}>
                      <td className="py-2.5 pr-2 font-mono text-slate-500">{idx + 1}.</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {med.medicineName}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{med.dosage || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono font-medium text-[#493461]">
                        {med.frequency || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{med.duration || '—'}</td>
                      <td className="py-2.5 text-slate-600">{med.instructions || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Care Instructions & Follow Up */}
          {(data.prescription.careInstructions || data.prescription.followUpAfter) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              {data.prescription.careInstructions && (
                <div>
                  <span className="font-bold uppercase tracking-wider text-[10px] text-slate-500 block">
                    Skincare & General Advice
                  </span>
                  <p className="text-slate-800 mt-1 whitespace-pre-wrap leading-relaxed">
                    {data.prescription.careInstructions}
                  </p>
                </div>
              )}
              {data.prescription.followUpAfter && (
                <div className="pt-1 border-t border-slate-200/80">
                  <span className="font-semibold text-slate-700">Next Follow-Up: </span>
                  <span className="font-bold text-[#7952A3]">{data.prescription.followUpAfter}</span>
                </div>
              )}
            </div>
          )}

          {/* Doctor Signature Block */}
          <div className="pt-8 flex items-end justify-between text-xs text-slate-500 border-t border-slate-200">
            <div>
              <div>Generated via DermCare Clinical OS</div>
              <div className="text-[11px]">Valid for clinical dermatology care only.</div>
            </div>
            <div className="text-right">
              <div className="h-8 w-44 border-b border-slate-400 mb-1" />
              <div className="font-semibold text-slate-900">{data.doctorName}</div>
              {data.doctorRegNo && (
                <div className="text-[11px] font-mono">Reg. {data.doctorRegNo}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
