/**
 * mockBackend.js
 * Loads the original 2,073 records from public/apdpms-data.json (extracted from
 * APDPMS Scrutiny Support Daily Log Book (1).xlsx) and persists any new/updated
 * entries in localStorage without hitting storage quota limits.
 */

import { computeSLAPreview } from '../utils/slaPreview.js';

const EDITS_KEY = 'scrutiny_apdpms_edits_v1';
let baseDbPromise = null;
let cachedBaseDb = null;

async function ensureBaseDb() {
  if (cachedBaseDb) return cachedBaseDb;
  if (!baseDbPromise) {
    baseDbPromise = fetch('/apdpms-data.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load apdpms-data.json');
        return res.json();
      })
      .then((data) => {
        cachedBaseDb = data;
        return data;
      });
  }
  return baseDbPromise;
}

const ALL_CAPABILITIES = [
  'VIEW_OVERALL_DASHBOARD',
  'VIEW_ENGINEER_DASHBOARD',
  'VIEW_TEAM_PERFORMANCE',
  'VIEW_SOURCE_DATA',
  'EXPORT_DATA',
  'VIEW_OWN_TICKETS',
  'VIEW_ALL_TICKETS_READONLY',
  'CREATE_TICKET',
  'UPDATE_OWN_TICKET',
  'UPDATE_ANY_TICKET',
  'REASSIGN_OWN_TICKET',
  'MANAGE_ENGINEERS',
  'CONFIGURE_GUEST_ACCESS',
  'MANAGE_ALL_USERS_RBAC',
];

const DEFAULT_ROLE_PERMISSIONS = {
  OWNER: [
    'VIEW_OVERALL_DASHBOARD',
    'VIEW_ENGINEER_DASHBOARD',
    'VIEW_TEAM_PERFORMANCE',
    'VIEW_SOURCE_DATA',
    'EXPORT_DATA',
    'VIEW_OWN_TICKETS',
    'VIEW_ALL_TICKETS_READONLY',
    'CREATE_TICKET',
    'UPDATE_OWN_TICKET',
    'UPDATE_ANY_TICKET',
    'REASSIGN_OWN_TICKET',
    'MANAGE_ENGINEERS',
    'CONFIGURE_GUEST_ACCESS',
  ],
  SUPPORT_ENGINEER: [
    'VIEW_ENGINEER_DASHBOARD',
    'VIEW_OWN_TICKETS',
    'VIEW_ALL_TICKETS_READONLY',
    'CREATE_TICKET',
    'UPDATE_OWN_TICKET',
    'REASSIGN_OWN_TICKET',
  ],
  VIEWER: ['VIEW_OVERALL_DASHBOARD'],
  GUEST: [],
};

function loadEdits() {
  try {
    const raw = localStorage.getItem(EDITS_KEY);
    if (!raw) return { added: [], updated: {}, auditLogs: [], employees: [], dropdowns: {}, rolePermissions: null, notifications: [] };
    const parsed = JSON.parse(raw);
    return {
      added: Array.isArray(parsed.added) ? parsed.added : [],
      updated: parsed.updated && typeof parsed.updated === 'object' ? parsed.updated : {},
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      employees: Array.isArray(parsed.employees) ? parsed.employees : [],
      dropdowns: parsed.dropdowns && typeof parsed.dropdowns === 'object' ? parsed.dropdowns : {},
      rolePermissions: parsed.rolePermissions && typeof parsed.rolePermissions === 'object' ? parsed.rolePermissions : null,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    };
  } catch {
    return { added: [], updated: {}, auditLogs: [], employees: [], dropdowns: {}, rolePermissions: null, notifications: [] };
  }
}

function saveEdits(edits) {
  localStorage.setItem(EDITS_KEY, JSON.stringify(edits));
}

function parseRawDurationHours(raw) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  const minMatch = s.match(/^(\d+(?:\.\d+)?)\s*min/);
  if (minMatch) return Math.round((Number(minMatch[1]) / 60) * 100) / 100;
  const hrMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:hr|hour|h)/);
  if (hrMatch) return Math.round(Number(hrMatch[1]) * 100) / 100;
  const num = Number(s);
  return !Number.isNaN(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

function evalRecord(rec) {
  const sla = computeSLAPreview(rec.startDate, rec.startTime, rec.endDate, rec.endTime, rec.fileStatus);
  const statusNorm = String(rec.fileStatus || '').trim().toLowerCase();

  let computedHours = statusNorm === 'resolved' ? sla.totalHours : null;
  if (statusNorm === 'resolved' && computedHours === null && rec.rawTotalHours) {
    computedHours = parseRawDurationHours(rec.rawTotalHours);
  }

  let slaLabel = statusNorm === 'resolved' ? sla.slaLabel : rec.fileStatus || 'Pending';
  let slaCompliant = statusNorm === 'resolved' ? Boolean(sla.compliant) : null;
  if (statusNorm === 'resolved' && rec.sla && (!sla.totalHours || slaLabel === 'End Date & Time required' || slaLabel === 'Resolved')) {
    slaLabel = rec.sla;
    slaCompliant = !rec.sla.toLowerCase().includes('more than 8');
  }

  let pendingAgingHours = null;
  if (statusNorm !== 'resolved' && rec.startDate) {
    const startDt = new Date(`${rec.startDate}T${rec.startTime || '00:00'}:00`);
    if (!Number.isNaN(startDt.getTime())) {
      pendingAgingHours = Math.max(0, Math.round(((Date.now() - startDt.getTime()) / 3600000) * 100) / 100);
    }
  }

  return {
    ...rec,
    totalHours: statusNorm === 'resolved' && computedHours !== null ? computedHours : '',
    computedHours,
    sla: slaLabel,
    slaCompliant,
    slaBreached: statusNorm === 'resolved' ? slaCompliant === false : false,
    pendingAgingHours,
  };
}

async function getMergedState() {
  const base = await ensureBaseDb();
  const edits = loadEdits();
  const baseRecords = base.records.map((r) => (edits.updated[r.recordId] ? { ...r, ...edits.updated[r.recordId] } : r));
  // Place newly added entries first (newest at the very top line)
  const records = [...edits.added.slice().reverse(), ...baseRecords];
  const employees = [...base.employees, ...edits.employees];
  const dropdowns = { ...base.dropdowns };
  for (const [cat, vals] of Object.entries(edits.dropdowns)) {
    dropdowns[cat] = Array.from(new Set([...(dropdowns[cat] || []), ...vals]));
  }
  return { records, employees, dropdowns, edits };
}

function canAccess(user, rec) {
  if (user.role === 'ADMIN') return true;
  const uName = user.name.toLowerCase();
  const uEmail = user.email.toLowerCase();
  return (
    String(rec.supportedBy || '').toLowerCase() === uName ||
    String(rec.assignedTo || '').toLowerCase() === uName ||
    String(rec.createdBy || '').toLowerCase() === uEmail
  );
}

function filterRecs(records, filters = {}) {
  const q = String(filters.query || '').trim().toLowerCase();
  return records.filter((r) => {
    if (q) {
      const hay = [r.recordId, r.ticketNo, r.fileNo, r.supportedBy, r.assignedTo, r.remarks].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.ticketNo && !String(r.ticketNo).toLowerCase().includes(filters.ticketNo.toLowerCase())) return false;
    if (filters.fileNo && !String(r.fileNo).toLowerCase().includes(filters.fileNo.toLowerCase())) return false;
    if (filters.recordId && !String(r.recordId).toLowerCase().includes(filters.recordId.toLowerCase())) return false;
    if (filters.permitType && r.permitType !== filters.permitType) return false;
    if (filters.application && r.application !== filters.application) return false;
    if (filters.proposalCategory && r.proposalCategory !== filters.proposalCategory) return false;
    if (filters.supportReason && r.supportReason !== filters.supportReason) return false;
    if (filters.fileStatus && r.fileStatus !== filters.fileStatus) return false;
    if (filters.sla && r.sla !== filters.sla) return false;
    if (filters.supportedBy && r.supportedBy !== filters.supportedBy) return false;
    if (filters.assignedTo && r.assignedTo !== filters.assignedTo) return false;
    if (filters.startDate && (!r.startDate || r.startDate < filters.startDate)) return false;
    if (filters.endDate && (!r.startDate || r.startDate > filters.endDate)) return false;
    return true;
  });
}

function computeKpis(records) {
  let resolved = 0;
  let pending = 0;
  let inProgress = 0;
  let onHold = 0;
  let totalResub = 0;
  let withResub = 0;
  let hoursSum = 0;
  let hoursCount = 0;
  let slaEligible = 0;
  let slaCompliant = 0;
  let slaBreached = 0;

  for (const r of records) {
    const s = String(r.fileStatus || '').toLowerCase();
    if (s === 'resolved') {
      resolved++;
      if (r.computedHours !== null && r.computedHours !== undefined) {
        hoursSum += Number(r.computedHours);
        hoursCount++;
      }
      if (r.slaCompliant !== null) {
        slaEligible++;
        if (r.slaCompliant) slaCompliant++;
        else slaBreached++;
      }
    } else if (s === 'in progress') inProgress++;
    else if (s === 'on hold') onHold++;
    else pending++;

    const resub = Number(r.resubmissionCount) || 0;
    totalResub += resub;
    if (resub > 0) withResub++;
  }

  const total = records.length;
  return {
    totalTickets: total,
    resolvedTickets: resolved,
    pendingTickets: pending,
    inProgressTickets: inProgress,
    onHoldTickets: onHold,
    avgResolutionTime: hoursCount > 0 ? Math.round((hoursSum / hoursCount) * 100) / 100 : 0,
    slaAchievementPct: slaEligible > 0 ? Math.round((slaCompliant / slaEligible) * 1000) / 10 : 0,
    slaBreachedTickets: slaBreached,
    totalResubmissions: totalResub,
    resolutionRate: total > 0 ? Math.round((resolved / total) * 1000) / 10 : 0,
    resubmissionRate: total > 0 ? Math.round((withResub / total) * 1000) / 10 : 0,
  };
}

export function getDemoUser(role = 'ADMIN') {
  const norm = role === 'TEAM' ? 'SUPPORT_ENGINEER' : String(role || 'ADMIN').toUpperCase();
  const edits = loadEdits();
  const rolePerms = { ...DEFAULT_ROLE_PERMISSIONS, ...(edits.rolePermissions || {}) };
  const actions = norm === 'ADMIN' ? ALL_CAPABILITIES.slice() : (rolePerms[norm] || []);
  return {
    employeeId: 'EMP-0001',
    name: norm === 'ADMIN' || norm === 'OWNER' ? 'Prachi' : 'Akhila',
    email: `${norm.toLowerCase()}@apdpms.local`,
    role: norm,
    department: 'Scrutiny Support',
    status: 'Active',
    picture: '',
    allowedPermits: ['ALL'],
    actions,
  };
}

export async function callMockApi(action, payload = {}, user) {
  const { records, employees, dropdowns, edits } = await getMergedState();
  const evaluated = records.map(evalRecord);

  switch (action) {
    case 'verifySession':
      return { sessionToken: 'demo-session-token', user };

    case 'loginWithPasscode': {
      const email = String(payload.email || '').trim().toLowerCase();
      if (!email) throw new Error('Email and Passcode are required.');
      const demo = getDemoUser('ADMIN');
      return { sessionToken: 'demo-session-token', user: { ...demo, email } };
    }

    case 'getDropdownOptions': {
      const allItems = {};
      for (const [cat, vals] of Object.entries(dropdowns)) {
        allItems[cat] = vals.map((v, i) => ({ category: cat, value: v, sortOrder: i + 1, active: true }));
      }
      return {
        options: dropdowns,
        allItems: user.role === 'ADMIN' ? allItems : undefined,
        employees: employees.filter((e) => e.status === 'Active'),
        slaBands: [
          { key: 'UNDER_2H', label: 'Less than 2 hours', minHours: 0, maxHours: 2, compliant: true },
          { key: '2_TO_4H', label: '2 to 4 hours', minHours: 2, maxHours: 4, compliant: true },
          { key: '4_TO_8H', label: '4 to 8 hours', minHours: 4, maxHours: 8, compliant: true },
          { key: 'OVER_8H', label: 'More than 8 hours', minHours: 8, maxHours: null, compliant: false },
        ],
      };
    }

    case 'createRecord': {
      const now = new Date().toISOString();
      const newRec = evalRecord({
        ...payload,
        sNo: records.length + 1,
        recordId: `SCR-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
        parentRecordId: payload.parentRecordId || '',
        activityType: payload.activityType || 'Initial',
        createdAt: now,
        updatedAt: now,
        createdBy: user.email,
        updatedBy: user.email,
      });
      edits.added.push(newRec);
      edits.auditLogs.push({
        logId: `LOG-${Date.now()}`,
        recordId: newRec.recordId,
        action: 'CREATE',
        user: user.email,
        timestamp: now,
        reason: 'Created via Entry Board',
      });
      saveEdits(edits);
      return newRec;
    }

    case 'updateRecord': {
      const existing = evaluated.find((r) => r.recordId === payload.recordId);
      if (!existing) throw new Error('Record not found.');
      const now = new Date().toISOString();
      const isExistingResolved = String(existing.fileStatus || '').toLowerCase() === 'resolved';

      if (!payload.directEdit && (isExistingResolved || payload.createLinkedActivity)) {
        const linked = evalRecord({
          ...payload,
          sNo: records.length + 1,
          recordId: `ACT-${Date.now().toString().slice(-6)}`,
          parentRecordId: existing.parentRecordId || existing.recordId,
          activityType: 'Follow-up',
          createdAt: now,
          updatedAt: now,
          createdBy: user.email,
          updatedBy: user.email,
        });
        edits.added.push(linked);
        edits.auditLogs.push({
          logId: `LOG-${Date.now()}`,
          recordId: linked.recordId,
          action: 'LINKED_ACTIVITY',
          user: user.email,
          timestamp: now,
          reason: payload.modificationReason || 'Linked activity created',
        });
        saveEdits(edits);
        return { mode: 'linked_activity_created', record: linked };
      }

      const diffFields = [
        ['fileNo', 'File No.'],
        ['ticketNo', 'Ticket No.'],
        ['permitType', 'Permit Type'],
        ['application', 'Application'],
        ['proposalCategory', 'Proposal Category'],
        ['supportReason', 'Support Reason'],
        ['supportedBy', 'Supported By'],
        ['assignedTo', 'Assigned To'],
        ['fileStatus', 'Status'],
        ['startDate', 'Start Date'],
        ['startTime', 'Start Time'],
        ['endDate', 'End Date'],
        ['endTime', 'End Time'],
        ['remarks', 'Remarks'],
        ['resubmissionCount', 'Resubmissions'],
      ];
      const changesList = [];
      for (const [fk, fl] of diffFields) {
        const oldVal = String(existing[fk] ?? '').trim();
        const newVal = String(payload[fk] ?? '').trim();
        if (oldVal !== newVal) {
          changesList.push(`${fl}: "${oldVal || '—'}" → "${newVal || '—'}"`);
        }
      }

      const nextActivityType =
        isExistingResolved && payload.directEdit
          ? (changesList.length > 0 ? `Re-edited: ${changesList.join('; ')}` : 'Re-edited')
          : existing.activityType || 'Initial';

      const updated = evalRecord({
        ...existing,
        ...payload,
        activityType: nextActivityType,
        updatedAt: now,
        updatedBy: user.email,
      });
      edits.updated[updated.recordId] = updated;
      edits.auditLogs.push({
        logId: `LOG-${Date.now()}`,
        recordId: updated.recordId,
        action: existing.fileStatus !== updated.fileStatus ? 'STATUS_CHANGE' : 'UPDATE',
        user: user.email,
        timestamp: now,
        reason: payload.modificationReason || 'Record updated',
      });
      saveEdits(edits);
      return { mode: 'updated_in_place', record: updated };
    }

    case 'searchTicket':
    case 'getMyRecords': {
      const accessible = evaluated.filter((r) => canAccess(user, r));
      const filtered = filterRecs(accessible, payload);
      const addedIds = new Set(edits.added.map((a) => a.recordId));
      const sorted = filtered.slice().sort((a, b) => {
        const aNew = addedIds.has(a.recordId);
        const bNew = addedIds.has(b.recordId);
        if (aNew && !bNew) return -1;
        if (!aNew && bNew) return 1;
        const da = `${a.startDate || ''} ${a.startTime || ''}`;
        const db = `${b.startDate || ''} ${b.startTime || ''}`;
        if (db !== da) return db.localeCompare(da);
        return (Number(b.sNo) || 0) - (Number(a.sNo) || 0);
      });
      const page = Number(payload.page) || 1;
      const pageSize = Number(payload.pageSize) || 20;
      const total = sorted.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const items = sorted.slice((page - 1) * pageSize, page * pageSize);
      return { items, total, page, pageSize, totalPages };
    }

    case 'getTicketDetails': {
      const record = evaluated.find((r) => r.recordId === payload.recordId);
      if (!record) throw new Error('Ticket not found.');
      const rootId = record.parentRecordId || record.recordId;
      const relatedActivities = evaluated.filter(
        (r) =>
          r.recordId !== record.recordId &&
          (r.recordId === rootId || r.parentRecordId === rootId || (r.ticketNo && r.ticketNo === record.ticketNo))
      );
      const auditLogs = edits.auditLogs.filter((l) => l.recordId === record.recordId);
      return { record, relatedActivities, auditLogs };
    }

    case 'getDashboardBundle': {
      const summary = await callMockApi('getDashboardSummary', payload, user);
      const charts = await callMockApi('getChartData', payload, user);
      const employeeAnalytics = await callMockApi('getEmployeeAnalytics', payload, user);
      return { summary, charts, employeeAnalytics };
    }

    case 'getDashboardSummary': {
      const accessible = evaluated.filter((r) => canAccess(user, r));
      const filtered = filterRecs(accessible, payload);
      return {
        role: user.role,
        kpis: computeKpis(filtered),
        recentSubmissions: filtered.slice(0, 15),
      };
    }

    case 'getChartData': {
      const accessible = evaluated.filter((r) => canAccess(user, r));
      const filtered = filterRecs(accessible, payload);
      const statusMap = { Resolved: 0, Pending: 0, 'In Progress': 0, 'On Hold': 0 };
      const dailyMap = {};
      const monthlyMap = {};
      const supMap = {};
      const asgMap = {};
      const permitMap = {};
      const reasonMap = {};
      const issueMonthlyMap = {};
      const issueMonthlyByYearMap = {};
      const yearsSet = new Set();
      const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const resubMap = { '0 Resubmissions': 0, '1 Resubmission': 0, '2+ Resubmissions': 0 };

      for (const r of filtered) {
        statusMap[r.fileStatus] = (statusMap[r.fileStatus] || 0) + 1;
        if (r.startDate) {
          dailyMap[r.startDate] = dailyMap[r.startDate] || { date: r.startDate, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
          dailyMap[r.startDate].received++;
          const m = r.startDate.slice(0, 7);
          monthlyMap[m] = monthlyMap[m] || { month: m, received: 0, resolved: 0, slaCompliant: 0, slaTotal: 0 };
          monthlyMap[m].received++;
        }
        if (String(r.fileStatus).toLowerCase() === 'resolved') {
          const d = r.endDate || r.startDate;
          if (d) {
            dailyMap[d] = dailyMap[d] || { date: d, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
            dailyMap[d].resolved++;
            if (r.computedHours !== null) {
              dailyMap[d].hoursSum += Number(r.computedHours);
              dailyMap[d].hoursCount++;
            }
            const rm = d.slice(0, 7);
            monthlyMap[rm] = monthlyMap[rm] || { month: rm, received: 0, resolved: 0, slaCompliant: 0, slaTotal: 0 };
            monthlyMap[rm].resolved++;
            if (r.slaCompliant !== null) {
              monthlyMap[rm].slaTotal++;
              if (r.slaCompliant) monthlyMap[rm].slaCompliant++;
            }
          }
        }
        const sup = r.supportedBy || 'Unassigned';
        supMap[sup] = supMap[sup] || { name: sup, handled: 0, resolved: 0, pending: 0 };
        supMap[sup].handled++;
        if (String(r.fileStatus).toLowerCase() === 'resolved') supMap[sup].resolved++;
        else supMap[sup].pending++;

        const asg = r.assignedTo || 'Unassigned';
        asgMap[asg] = asgMap[asg] || { name: asg, resolved: 0, pending: 0 };
        if (String(r.fileStatus).toLowerCase() === 'resolved') asgMap[asg].resolved++;
        else asgMap[asg].pending++;

        if (r.permitType) permitMap[r.permitType] = (permitMap[r.permitType] || 0) + 1;
        if (r.supportReason) {
          reasonMap[r.supportReason] = (reasonMap[r.supportReason] || 0) + 1;
          if (!issueMonthlyMap[r.supportReason]) {
            issueMonthlyMap[r.supportReason] = MONTH_NAMES.map((m) => ({ month: m, count: 0 }));
          }
          if (!issueMonthlyByYearMap[r.supportReason]) {
            issueMonthlyByYearMap[r.supportReason] = {};
          }
          if (r.startDate && r.startDate.length >= 7) {
            const yr = r.startDate.slice(0, 4);
            yearsSet.add(yr);
            if (!issueMonthlyByYearMap[r.supportReason][yr]) {
              issueMonthlyByYearMap[r.supportReason][yr] = MONTH_NAMES.map((m) => ({ month: m, count: 0 }));
            }
            const mIdx = Number(r.startDate.slice(5, 7)) - 1;
            if (mIdx >= 0 && mIdx < 12) {
              issueMonthlyMap[r.supportReason][mIdx].count++;
              issueMonthlyByYearMap[r.supportReason][yr][mIdx].count++;
            }
          }
        }
        const rc = Number(r.resubmissionCount) || 0;
        if (rc === 0) resubMap['0 Resubmissions']++;
        else if (rc === 1) resubMap['1 Resubmission']++;
        else resubMap['2+ Resubmissions']++;
      }

      const dailyVolume = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({
        date: d.date,
        received: d.received,
        resolved: d.resolved,
        avgResolutionHours: d.hoursCount > 0 ? Math.round((d.hoursSum / d.hoursCount) * 100) / 100 : 0,
      }));

      const monthlyTrends = Object.values(monthlyMap).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({
        month: m.month,
        received: m.received,
        resolved: m.resolved,
        slaAchievementPct: m.slaTotal > 0 ? Math.round((m.slaCompliant / m.slaTotal) * 1000) / 10 : 0,
      }));

      return {
        statusDistribution: Object.entries(statusMap).map(([name, value]) => ({ name, value })),
        dailyVolume,
        monthlyTrends,
        employeePerformance: Object.values(supMap),
        permitTypeDistribution: Object.entries(permitMap).map(([name, value]) => ({ name, value })),
        supportReasonDistribution: Object.entries(reasonMap)
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value),
        issueMonthlyBreakdown: issueMonthlyMap,
        issueMonthlyByYear: issueMonthlyByYearMap,
        availableYears: Array.from(yearsSet).sort((a, b) => b.localeCompare(a)),
        resubmissionAnalytics: Object.entries(resubMap).map(([name, value]) => ({ name, value })),
        assignedWorkload: Object.values(asgMap),
      };
    }

    case 'getEmployeeAnalytics': {
      const accessible = evaluated.filter((r) => canAccess(user, r));
      const filtered = filterRecs(accessible, payload);
      const sup = {};
      const asg = {};
      for (const r of filtered) {
        const sName = r.supportedBy || 'Unassigned';
        sup[sName] = sup[sName] || {
          employeeName: sName,
          totalHandled: 0,
          resolvedTickets: 0,
          pendingTickets: 0,
          inProgressTickets: 0,
          hoursSum: 0,
          hoursCount: 0,
          slaCompliant: 0,
          slaEligible: 0,
          resubmissionCount: 0,
          days: new Set(),
          months: new Set(),
        };
        const s = sup[sName];
        s.totalHandled++;
        if (r.startDate) {
          s.days.add(r.startDate);
          s.months.add(r.startDate.slice(0, 7));
        }
        if (r.fileStatus === 'Resolved') {
          s.resolvedTickets++;
          if (r.computedHours !== null) {
            s.hoursSum += Number(r.computedHours);
            s.hoursCount++;
          }
          if (r.slaCompliant !== null) {
            s.slaEligible++;
            if (r.slaCompliant) s.slaCompliant++;
          }
        } else if (r.fileStatus === 'In Progress') s.inProgressTickets++;
        else s.pendingTickets++;
        s.resubmissionCount += Number(r.resubmissionCount) || 0;

        if (r.assignedTo) {
          const aName = r.assignedTo;
          asg[aName] = asg[aName] || {
            employeeName: aName,
            totalAssigned: 0,
            resolvedTickets: 0,
            pendingTickets: 0,
            inProgressTickets: 0,
            resubmissionCount: 0,
          };
          asg[aName].totalAssigned++;
          if (r.fileStatus === 'Resolved') asg[aName].resolvedTickets++;
          else if (r.fileStatus === 'In Progress') asg[aName].inProgressTickets++;
          else asg[aName].pendingTickets++;
          asg[aName].resubmissionCount += Number(r.resubmissionCount) || 0;
        }
      }

      const supportPerformance = Object.values(sup).map((s) => {
        const avgResolutionTime = s.hoursCount > 0 ? Math.round((s.hoursSum / s.hoursCount) * 100) / 100 : 0;
        const slaAchievementPct = s.slaEligible > 0 ? Math.round((s.slaCompliant / s.slaEligible) * 1000) / 10 : 0;
        const resRate = s.totalHandled > 0 ? (s.resolvedTickets / s.totalHandled) * 100 : 0;
        return {
          employeeName: s.employeeName,
          totalHandled: s.totalHandled,
          resolvedTickets: s.resolvedTickets,
          pendingTickets: s.pendingTickets,
          inProgressTickets: s.inProgressTickets,
          avgResolutionTime,
          slaAchievementPct,
          resubmissionCount: s.resubmissionCount,
          dailyWorkload: Math.round((s.totalHandled / (s.days.size || 1)) * 10) / 10,
          monthlyWorkload: Math.round((s.totalHandled / (s.months.size || 1)) * 10) / 10,
          productivityIndex: Math.round((slaAchievementPct * 0.5 + resRate * 0.5) * 10) / 10,
        };
      });

      return { supportPerformance, assignedPerformance: Object.values(asg) };
    }

    case 'getSLAReport': {
      const accessible = evaluated.filter((r) => canAccess(user, r));
      const filtered = filterRecs(accessible, payload);
      const breachedTickets = filtered.filter((r) => r.slaBreached);
      const pendingAgingTickets = filtered.filter((r) => String(r.fileStatus).toLowerCase() !== 'resolved');
      const eligible = filtered.filter((r) => String(r.fileStatus).toLowerCase() === 'resolved' && r.slaCompliant !== null);
      const compliant = eligible.filter((r) => r.slaCompliant).length;
      return {
        slaAchievementPct: eligible.length > 0 ? Math.round((compliant / eligible.length) * 1000) / 10 : 0,
        eligibleResolved: eligible.length,
        compliantCount: compliant,
        breachedCount: breachedTickets.length,
        bandBreakdown: [
          { label: 'Less than 2 hours', compliant: true, count: filtered.filter((r) => r.sla === 'Less than 2 hours').length },
          { label: '2 to 4 hours', compliant: true, count: filtered.filter((r) => r.sla === '2 to 4 hours').length },
          { label: '4 to 8 hours', compliant: true, count: filtered.filter((r) => r.sla === '4 to 8 hours').length },
          { label: 'More than 8 hours', compliant: false, count: breachedTickets.length },
        ],
        breachedTickets,
        pendingAgingTickets,
      };
    }

    case 'exportReport':
      return { records: filterRecs(evaluated.filter((r) => canAccess(user, r)), payload) };

    case 'reassignTicket': {
      const existing = evaluated.find((r) => r.recordId === payload.recordId);
      if (!existing) throw new Error('Record not found.');
      const reason = String(payload.reason || '').trim();
      const toUser = String(payload.toUser || '').trim();
      if (!toUser) throw new Error('Target colleague is required.');
      if (reason.length < 5) throw new Error('Mandatory reassignment reason must be at least 5 characters.');
      const now = new Date().toISOString();
      const updated = evalRecord({
        ...existing,
        assignedTo: toUser,
        activityType: `Reassigned to ${toUser}`,
        updatedAt: now,
        updatedBy: user.email,
      });
      edits.updated[updated.recordId] = updated;
      edits.auditLogs.push({
        logId: `LOG-${Date.now()}`,
        recordId: updated.recordId,
        action: 'REASSIGN',
        user: user.email,
        timestamp: now,
        reason,
      });
      edits.notifications.unshift({
        notificationId: `NTF-${Date.now()}`,
        type: 'REASSIGNMENT',
        recordId: updated.recordId,
        fileNo: existing.fileNo,
        fromUser: user.name,
        toUser,
        reason,
        readBy: [],
        createdAt: now,
      });
      saveEdits(edits);
      return { ok: true, assignedTo: toUser, record: updated };
    }

    case 'getEngineerDashboard': {
      const todayStr = new Date().toISOString().slice(0, 10);
      const uName = user.name.toLowerCase();
      const myTickets = evaluated.filter(
        (r) =>
          String(r.supportedBy || '').toLowerCase() === uName ||
          String(r.assignedTo || '').toLowerCase() === uName
      );
      let resolved = 0;
      let pending = 0;
      let today = 0;
      const summaryMap = {};
      for (const r of evaluated) {
        if (r.startDate === todayStr) today++;
        const st = String(r.fileStatus || '').toLowerCase();
        if (st === 'resolved') resolved++;
        else pending++;
        const emp = r.supportedBy || 'Unassigned';
        if (!summaryMap[emp]) {
          summaryMap[emp] = { employeeName: emp, totalHandled: 0, resolved: 0, pending: 0, inProgress: 0 };
        }
        summaryMap[emp].totalHandled++;
        if (st === 'resolved') summaryMap[emp].resolved++;
        else if (st === 'in progress') summaryMap[emp].inProgress++;
        else summaryMap[emp].pending++;
      }
      return {
        myTickets,
        teamCounts: { total: evaluated.length, today, resolved, pending },
        colleagueSummary: Object.values(summaryMap).sort((a, b) => b.resolved - a.resolved),
      };
    }

    case 'getEmployees':
      return employees.map((e) => ({
        ...e,
        role: e.role === 'TEAM' ? 'SUPPORT_ENGINEER' : e.role,
        allowedPermits: e.allowedPermits || ['ALL'],
        customActions: e.customActions || [],
      }));

    case 'saveEmployee': {
      const idx = edits.employees.findIndex((e) => e.email === payload.email);
      const item = {
        ...payload,
        employeeId: payload.employeeId || `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
        allowedPermits: payload.allowedPermits || ['ALL'],
        customActions: payload.customActions || [],
      };
      if (idx >= 0) edits.employees[idx] = item;
      else edits.employees.push(item);
      saveEdits(edits);
      return item;
    }

    case 'getRolePermissions': {
      const rolePermissions = { ...DEFAULT_ROLE_PERMISSIONS, ...(edits.rolePermissions || {}) };
      return { rolePermissions, allCapabilities: ALL_CAPABILITIES };
    }

    case 'saveRolePermissions': {
      edits.rolePermissions = {
        ...DEFAULT_ROLE_PERMISSIONS,
        ...(edits.rolePermissions || {}),
        [payload.role]: payload.actions || [],
      };
      saveEdits(edits);
      return { role: payload.role, actions: payload.actions || [] };
    }

    case 'getNotifications': {
      const notifications = (edits.notifications || []).map((n) => ({
        ...n,
        unread: !(n.readBy || []).includes(user.email),
      }));
      return { notifications };
    }

    case 'markNotificationRead': {
      const target = (edits.notifications || []).find((n) => n.notificationId === payload.notificationId);
      if (target) {
        target.readBy = Array.from(new Set([...(target.readBy || []), user.email]));
        saveEdits(edits);
      }
      return { ok: true };
    }

    case 'saveDropdownOption': {
      const list = edits.dropdowns[payload.category] || [];
      if (!list.includes(payload.value)) list.push(payload.value);
      edits.dropdowns[payload.category] = list;
      saveEdits(edits);
      return payload;
    }

    case 'initializeDatabase':
      return { spreadsheetName: 'APDPMS Scrutiny Support Daily Log Book (1).xlsx' };

    default:
      return {};
  }
}
