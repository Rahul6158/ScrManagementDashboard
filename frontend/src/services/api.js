/**
 * api.js
 * Central API client communicating with Google Apps Script Web App backend.
 */

import { callMockApi, getDemoUser } from './mockBackend';

const APPS_SCRIPT_URL = import.meta.env.VITE_APPS_SCRIPT_URL || '';
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

// In-memory read cache for instant tab switching
const readCache = new Map();
const CACHEABLE_ACTIONS = new Set([
  'getDashboardSummary',
  'getChartData',
  'getEmployeeAnalytics',
  'getSLAReport',
  'getDropdownOptions',
]);
const MUTATION_ACTIONS = new Set([
  'createRecord',
  'updateRecord',
  'saveEmployee',
  'saveDropdownOption',
  'initializeDatabase',
]);

export function getCachedResult(action, payload = {}) {
  const key = `${action}:${JSON.stringify(payload)}`;
  return readCache.get(key) || null;
}

export function invalidateReadCache() {
  readCache.clear();
}

export function isBackendConfigured() {
  return (
    Boolean(APPS_SCRIPT_URL) &&
    !APPS_SCRIPT_URL.includes('YOUR_DEPLOYMENT_ID') &&
    Boolean(GOOGLE_CLIENT_ID) &&
    !GOOGLE_CLIENT_ID.includes('YOUR_GOOGLE_CLIENT_ID')
  );
}

export function getGoogleClientId() {
  return GOOGLE_CLIENT_ID;
}

export function getAppsScriptUrl() {
  return APPS_SCRIPT_URL;
}

function getStoredToken() {
  return sessionStorage.getItem('scrutiny_id_token') || '';
}

async function callApi(action, payload = {}, overrideToken = null) {
  if (MUTATION_ACTIONS.has(action)) {
    readCache.clear();
  }

  const cacheKey = `${action}:${JSON.stringify(payload)}`;
  if (CACHEABLE_ACTIONS.has(action) && readCache.has(cacheKey)) {
    return readCache.get(cacheKey);
  }

  const demoRole = sessionStorage.getItem('scrutiny_demo_role');
  if (demoRole && !isBackendConfigured()) {
    const res = await callMockApi(action, payload, getDemoUser(demoRole));
    if (CACHEABLE_ACTIONS.has(action)) {
      readCache.set(cacheKey, res);
    }
    return res;
  }

  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('YOUR_DEPLOYMENT_ID')) {
    throw new Error('Backend URL is not configured. Set VITE_APPS_SCRIPT_URL in your .env file.');
  }

  const idToken = overrideToken || getStoredToken();
  if (!idToken) {
    throw new Error('Authentication required. Please sign in with Google.');
  }

  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      idToken,
      payload,
    }),
  });

  if (!response.ok) {
    throw new Error(`Network error (${response.status}): Unable to reach backend service.`);
  }

  const json = await response.json();
  if (!json.success) {
    throw new Error(json.message || 'Operation failed on server.');
  }

  if (CACHEABLE_ACTIONS.has(action)) {
    readCache.set(cacheKey, json.data);
  }

  return json.data;
}

export const api = {
  verifySession: (idToken) => callApi('verifySession', {}, idToken),
  createRecord: (payload) => callApi('createRecord', payload),
  updateRecord: (payload) => callApi('updateRecord', payload),
  searchTicket: (payload) => callApi('searchTicket', payload),
  getTicketDetails: (recordId) => callApi('getTicketDetails', { recordId }),
  getMyRecords: (payload) => callApi('getMyRecords', payload),
  getDashboardSummary: (payload) => callApi('getDashboardSummary', payload),
  getEmployeeAnalytics: (payload) => callApi('getEmployeeAnalytics', payload),
  getSLAReport: (payload) => callApi('getSLAReport', payload),
  getChartData: (payload) => callApi('getChartData', payload),
  exportReport: (payload) => callApi('exportReport', payload),
  getDropdownOptions: () => callApi('getDropdownOptions', {}),
  getEmployees: () => callApi('getEmployees', {}),
  saveEmployee: (payload) => callApi('saveEmployee', payload),
  saveDropdownOption: (payload) => callApi('saveDropdownOption', payload),
  initializeDatabase: () => callApi('initializeDatabase', {}),
};
