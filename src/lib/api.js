import { Platform } from 'react-native';

const getBaseUrl = () => {
  // 1. Check if you have an environment variable set
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // 2. FOR PHYSICAL DEVICE TESTING:
  // Updated to the correct LAN IP (where Metro is running) and FastAPI's default port 8000
  return 'http://10.233.209.176:8000';
};

export const API_URL = getBaseUrl();

/**
 * Helper to ping the FastAPI backend health check
 */
export const checkBackendHealth = async () => {
  try {
    const res = await fetch(`${API_URL}/health`);
    const data = await res.json();
    return data;
  } catch (error) {
    console.error('Backend connection failed:', error);
    throw error;
  }
};

/**
 * Post a new opportunity via the FastAPI backend.
 * Falls back details: POST /opportunities
 */
export const postOpportunity = async (payload, authToken) => {
  const res = await fetch(`${API_URL}/opportunities`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Request failed with status ${res.status}`);
  }
  return res.json();
};

/**
 * Update user profile via the FastAPI backend.
 * POST /profiles/update
 */
export const updateProfile = async (payload, authToken) => {
  const res = await fetch(`${API_URL}/profiles/update`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Request failed with status ${res.status}`);
  }
  return res.json();
};

/**
 * Fetch pending incoming requests for opportunities owned by the user.
 * GET /incoming-requests/{userId}
 */
export const fetchIncomingRequests = async (userId) => {
  const res = await fetch(`${API_URL}/incoming-requests/${userId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Request failed with status ${res.status}`);
  }
  return res.json();
};

/**
 * Accept or reject an application.
 * PATCH /applications/{applicationId}/status
 * @param {string} applicationId
 * @param {'accepted'|'rejected'} status
 */
export const updateApplicationStatus = async (applicationId, status) => {
  const res = await fetch(`${API_URL}/applications/${applicationId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Request failed with status ${res.status}`);
  }
  return res.json();
};
