import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save, RotateCcw, Clock, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { computeSLAPreview } from '../../utils/slaPreview';
import { SLABadge } from '../../components/common/StatusBadge';
import { CustomSelect } from '../../components/common/CustomSelect';

function makeClientRequestId() {
  return `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getLocalISODate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const INITIAL_FORM = {
  fileNo: '',
  fileSentDate: '',
  fileAssignedConsole: '',
  ticketNo: '',
  permitType: '',
  application: '',
  proposalCategory: '',
  supportedBy: '',
  assignedTo: '',
  supportReason: '',
  fileStatus: 'Pending',
  resubmissionCount: 0,
  remarks: '',
  startDate: getLocalISODate(),
  startTime: '',
  endDate: '',
  endTime: '',
};

export function NewSupportEntry() {
  const { user, dropdowns } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    supportedBy: user?.name || '',
  }));
  const [clientRequestId, setClientRequestId] = useState(makeClientRequestId);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];
  const slaBands = dropdowns?.slaBands || [];

  const slaPreview = useMemo(
    () =>
      computeSLAPreview(
        form.startDate,
        form.startTime,
        form.endDate,
        form.endTime,
        form.fileStatus,
        slaBands
      ),
    [form.startDate, form.startTime, form.endDate, form.endTime, form.fileStatus, slaBands]
  );

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.fileNo.trim()) nextErrors.fileNo = 'Required';
    if (!form.permitType) nextErrors.permitType = 'Required';
    if (!form.supportedBy) nextErrors.supportedBy = 'Required';
    if (!form.fileStatus) nextErrors.fileStatus = 'Required';
    if (!form.startDate) nextErrors.startDate = 'Required';
    if (!form.startTime) nextErrors.startTime = 'Required';

    if (form.fileStatus.toLowerCase() === 'resolved') {
      if (!form.endDate) nextErrors.endDate = 'Required';
      if (!form.endTime) nextErrors.endTime = 'Required';
    }

    if (slaPreview.error) {
      nextErrors.endTime = slaPreview.error;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!validate()) {
      toast.error('Please fix the highlighted validation errors.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createRecord({
        ...form,
        clientRequestId,
      });
      sessionStorage.setItem(
        'scrutiny_new_highlight',
        JSON.stringify({ recordId: created.recordId, expiresAt: Date.now() + 20000 })
      );
      toast.success(`Support entry created (${created.recordId}).`);
      setClientRequestId(makeClientRequestId());
      navigate('/data');
    } catch (err) {
      toast.error(err.message || 'Failed to submit support entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setForm({ ...INITIAL_FORM, supportedBy: user?.name || '' });
    setErrors({});
    setClientRequestId(makeClientRequestId());
  };

  const inputCls = (field, isEmpty = false) =>
    `w-full rounded-lg border-[1.5px] px-3.5 py-2.5 text-[15px] font-normal shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] transition-colors placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
      isEmpty ? 'text-slate-400' : 'text-[#141414]'
    } ${
      errors[field]
        ? 'border-red-500 bg-red-50/60'
        : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-white'
    }`;

  const labelCls = 'block text-[13px] font-bold tracking-tight text-[#141414] mb-1.5 truncate';

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#DFD6C5] p-6 sm:p-7 shadow-sm space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-5">
        {/* Row 1: Application Details */}
        <div>
          <label className={labelCls}>
            File No. <span className="text-red-500">*</span>
            {errors.fileNo && <span className="ml-1 text-[10px] text-red-600">({errors.fileNo})</span>}
          </label>
          <input
            type="text"
            value={form.fileNo}
            onChange={(e) => handleChange('fileNo', e.target.value)}
            placeholder="e.g., PER/1086/5458/2026"
            className={inputCls('fileNo')}
          />
        </div>

        <div>
          <label className={labelCls}>Ticket No. / Tracker No.</label>
          <input
            type="text"
            value={form.ticketNo}
            onChange={(e) => handleChange('ticketNo', e.target.value)}
            placeholder="Optional (e.g., 3083)"
            className={inputCls('ticketNo')}
          />
        </div>

        <div>
          <label className={labelCls}>
            Permit Type <span className="text-red-500">*</span>
            {errors.permitType && <span className="ml-1 text-[10px] text-red-600">({errors.permitType})</span>}
          </label>
          <CustomSelect
            value={form.permitType}
            onChange={(val) => handleChange('permitType', val)}
            options={options['Permit Type'] || []}
            placeholder="Select Permit Type"
            hasError={Boolean(errors.permitType)}
          />
        </div>

        <div>
          <label className={labelCls}>Application</label>
          <CustomSelect
            value={form.application}
            onChange={(val) => handleChange('application', val)}
            options={options['Application'] || []}
            placeholder="Select Application"
          />
        </div>

        <div>
          <label className={labelCls}>Proposal Category</label>
          <CustomSelect
            value={form.proposalCategory}
            onChange={(val) => handleChange('proposalCategory', val)}
            options={options['Proposal Category'] || []}
            placeholder="Select Proposal Category"
          />
        </div>

        {/* Row 2: Dates & Assignment */}
        <div>
          <label className={labelCls}>File Sent to Scrutiny Date</label>
          <input
            type="date"
            value={form.fileSentDate}
            onChange={(e) => handleChange('fileSentDate', e.target.value)}
            className={inputCls('fileSentDate')}
          />
        </div>

        <div>
          <label className={labelCls}>File Assigned to Console</label>
          <input
            type="date"
            value={form.fileAssignedConsole}
            onChange={(e) => handleChange('fileAssignedConsole', e.target.value)}
            className={inputCls('fileAssignedConsole')}
          />
        </div>

        <div>
          <label className={labelCls}>
            Supported By <span className="text-red-500">*</span>
            {errors.supportedBy && <span className="ml-1 text-[10px] text-red-600">({errors.supportedBy})</span>}
          </label>
          <CustomSelect
            value={form.supportedBy}
            onChange={(val) => handleChange('supportedBy', val)}
            options={employees.map((emp) => emp.name)}
            placeholder="Select Support Employee"
            hasError={Boolean(errors.supportedBy)}
          />
        </div>

        <div>
          <label className={labelCls}>Assigned To (File Owner)</label>
          <CustomSelect
            value={form.assignedTo}
            onChange={(val) => handleChange('assignedTo', val)}
            options={employees.map((emp) => emp.name)}
            placeholder="Select Assigned Employee"
          />
        </div>

        <div>
          <label className={labelCls}>Scrutiny Support Reason</label>
          <CustomSelect
            value={form.supportReason}
            onChange={(val) => handleChange('supportReason', val)}
            options={options['Scrutiny Support Reason'] || []}
            placeholder="Select Reason"
          />
        </div>

        {/* Row 3: Status & Time Tracking */}
        <div>
          <label className={labelCls}>
            File Status <span className="text-red-500">*</span>
            {errors.fileStatus && <span className="ml-1 text-[10px] text-red-600">({errors.fileStatus})</span>}
          </label>
          <CustomSelect
            value={form.fileStatus}
            onChange={(val) => handleChange('fileStatus', val)}
            options={options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']}
            placeholder="Select Status"
            hasError={Boolean(errors.fileStatus)}
            allowEmpty={false}
          />
        </div>

        <div>
          <label className={labelCls}>
            Start Date <span className="text-red-500">*</span>
            {errors.startDate && <span className="ml-1 text-[10px] text-red-600">({errors.startDate})</span>}
          </label>
          <input
            type="date"
            value={form.startDate}
            onChange={(e) => handleChange('startDate', e.target.value)}
            className={inputCls('startDate')}
          />
        </div>

        <div>
          <label className={labelCls}>
            Start Time <span className="text-red-500">*</span>
            {errors.startTime && <span className="ml-1 text-[10px] text-red-600">({errors.startTime})</span>}
          </label>
          <input
            type="time"
            value={form.startTime}
            onChange={(e) => handleChange('startTime', e.target.value)}
            className={inputCls('startTime')}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Date {form.fileStatus === 'Resolved' && <span className="text-red-500">*</span>}
            {errors.endDate && <span className="ml-1 text-[10px] text-red-600">({errors.endDate})</span>}
          </label>
          <input
            type="date"
            value={form.endDate}
            onChange={(e) => handleChange('endDate', e.target.value)}
            className={inputCls('endDate')}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Time {form.fileStatus === 'Resolved' && <span className="text-red-500">*</span>}
            {errors.endTime && <span className="ml-1 text-[10px] text-red-600">({errors.endTime})</span>}
          </label>
          <input
            type="time"
            value={form.endTime}
            onChange={(e) => handleChange('endTime', e.target.value)}
            className={inputCls('endTime')}
          />
        </div>

        {/* Row 4: Remarks + Resubmission Count */}
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-4">
          <label className={labelCls}>Remarks</label>
          <input
            type="text"
            value={form.remarks}
            onChange={(e) => handleChange('remarks', e.target.value)}
            placeholder="Enter scrutiny observations, clarifications, or resolution notes..."
            className={inputCls('remarks')}
          />
        </div>

        <div>
          <label className={labelCls}>File Resubmission Count</label>
          <input
            type="number"
            min="0"
            value={form.resubmissionCount}
            onChange={(e) => handleChange('resubmissionCount', Math.max(0, Number(e.target.value) || 0))}
            className={inputCls('resubmissionCount')}
          />
        </div>
      </div>

      {/* Bottom Bar: Live SLA Preview + Actions */}
      <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Clock className="h-4 w-4" />
            <span>Total Hours:</span>
            <strong className="text-slate-900 tabular-nums">
              {slaPreview.totalHours !== null ? `${slaPreview.totalHours} hrs` : '—'}
            </strong>
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span>SLA:</span>
            <SLABadge
              sla={slaPreview.slaLabel}
              compliant={slaPreview.compliant}
              breached={slaPreview.compliant === false}
            />
          </div>
          {slaPreview.error && (
            <div className="flex items-center gap-1.5 text-xs text-red-600 font-medium">
              <AlertCircle className="h-4 w-4" />
              {slaPreview.error}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleReset}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#141414] text-sm font-semibold text-[#FAF7F2] hover:bg-[#27272A] shadow-xs disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Entry'}
          </button>
        </div>
      </div>
    </form>
  );
}
