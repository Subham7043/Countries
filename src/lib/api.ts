import { auth } from './firebase';

export interface ExtractedBillResult {
  merchantName: string;
  billDate: string;
  totalAmount: number;
  taxAmount: number;
  items: string[];
}

export interface AdminStatusResponse {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  claimedEmail?: string;
}

export interface AdminSession {
  token: string;
  email: string;
  expiresAt: number;
  source: 'env' | 'claimed';
}

export interface AdminOverviewResponse {
  adminEmail: string;
  authSource: 'env' | 'claimed';
  geminiConfigured: boolean;
  uploadedFiles: Array<{
    filename: string;
    url: string;
    sizeBytes: number;
    uploadedAt: string;
  }>;
  serverTime: string;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadAssetFile(file: File): Promise<string> {
  const base64 = await fileToBase64(file);
  const headers = await getBearerHeaders();
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileBase64: base64,
      mimeType: file.type || 'image/jpeg',
    }),
  });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Failed to upload file.');
  }
  return data.url;
}

export async function extractBillWithAI(
  fileBase64: string,
  mimeType: string,
  notes?: string,
): Promise<ExtractedBillResult> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/bills/extract', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileBase64, mimeType, notes }),
  });
  const data = (await res.json()) as Partial<ExtractedBillResult> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'AI bill extraction failed.');
  }
  return {
    merchantName: data.merchantName || '',
    billDate: data.billDate || '',
    totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
    taxAmount: typeof data.taxAmount === 'number' ? data.taxAmount : 0,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function fetchAdminStatus(): Promise<AdminStatusResponse> {
  const res = await fetch('/api/admin/status');
  const data = (await res.json()) as AdminStatusResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to check admin status.');
  }
  return data;
}

export async function bootstrapAdminAccount(email: string, password: string): Promise<AdminSession> {
  const res = await fetch('/api/admin/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as {
    token?: string;
    admin?: { email: string; expiresAt: number; source: 'env' | 'claimed' };
    error?: string;
  };
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'Failed to initialize admin credentials.');
  }
  return {
    token: data.token,
    email: data.admin.email,
    expiresAt: data.admin.expiresAt,
    source: data.admin.source,
  };
}

export async function loginAdminPortal(email: string, password: string): Promise<AdminSession> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as {
    token?: string;
    admin?: { email: string; expiresAt: number; source: 'env' | 'claimed' };
    error?: string;
  };
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'Invalid admin login credentials.');
  }
  return {
    token: data.token,
    email: data.admin.email,
    expiresAt: data.admin.expiresAt,
    source: data.admin.source,
  };
}

export async function logoutAdminPortal(token: string): Promise<void> {
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchAdminOverview(token: string): Promise<AdminOverviewResponse> {
  const res = await fetch('/api/admin/overview', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json()) as AdminOverviewResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load admin overview.');
  }
  return data;
}

export async function deleteAdminUploadedFile(token: string, filename: string): Promise<void> {
  const res = await fetch(`/api/admin/uploads/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json()) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to delete file.');
  }
}
