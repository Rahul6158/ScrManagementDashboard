/**
 * slaPreview.js
 * Client-side preview for Total Hours & SLA category while filling forms.
 * Authoritative SLA calculations always run on the Apps Script backend.
 */

export function parseLocalDateTime(dateStr, timeStr) {
  if (!dateStr) return null;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);

  let hours = 0;
  let minutes = 0;
  if (timeStr) {
    const tParts = timeStr.split(':');
    hours = Number(tParts[0]) || 0;
    minutes = Number(tParts[1]) || 0;
  }

  const dt = new Date(year, month, day, hours, minutes, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function computeSLAPreview(startDate, startTime, endDate, endTime, fileStatus, slaBands = []) {
  const status = (fileStatus || '').trim();
  const isResolved = status.toLowerCase() === 'resolved';
  const startDt = parseLocalDateTime(startDate, startTime);
  const endDt = parseLocalDateTime(endDate, endTime);

  if (!startDt) {
    return { totalHours: null, slaLabel: status || 'Pending', error: null };
  }

  if (!isResolved || !endDt) {
    return {
      totalHours: null,
      slaLabel: isResolved ? 'End Date & Time required' : `${status || 'Pending'} (In Progress)`,
      error: null,
    };
  }

  const diffMs = endDt.getTime() - startDt.getTime();
  if (diffMs < 0) {
    return {
      totalHours: null,
      slaLabel: 'Invalid Range',
      error: 'End Date/Time cannot be earlier than Start Date/Time.',
    };
  }

  const totalHours = Math.round((diffMs / 3600000) * 100) / 100;
  const bands = slaBands.length > 0 ? slaBands : [
    { label: 'Less than 2 hours', minHours: 0, maxHours: 2, compliant: true },
    { label: '2 to 4 hours', minHours: 2, maxHours: 4, compliant: true },
    { label: '4 to 8 hours', minHours: 4, maxHours: 8, compliant: true },
    { label: 'More than 8 hours', minHours: 8, maxHours: null, compliant: false },
  ];

  let matched = bands[bands.length - 1];
  for (const b of bands) {
    const aboveMin = totalHours >= b.minHours;
    const belowMax = b.maxHours === null || b.maxHours === undefined ? true : totalHours < b.maxHours;
    if (aboveMin && belowMax) {
      matched = b;
      break;
    }
  }

  return {
    totalHours,
    slaLabel: matched.label,
    compliant: matched.compliant,
    error: null,
  };
}
