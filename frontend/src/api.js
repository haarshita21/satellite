const API_BASE = '/api';

export async function fetchLandfills() {
  const res = await fetch(`${API_BASE}/landfills`);
  if (!res.ok) throw new Error('Failed to load landfills');
  return res.json();
}

export async function fetchLandfillDetail(landfillId) {
  const res = await fetch(`${API_BASE}/landfills/${encodeURIComponent(landfillId)}`);
  if (!res.ok) throw new Error('Failed to load landfill dataset');
  return res.json();
}

export async function fetchLandfillForecast(landfillId, series = 'approved') {
  const res = await fetch(
    `${API_BASE}/landfills/${encodeURIComponent(landfillId)}/forecast?series=${encodeURIComponent(series)}`
  );
  if (!res.ok) throw new Error('Failed to load forecast');
  return res.json();
}

export async function uploadLandfill(formData) {
  const res = await fetch(`${API_BASE}/landfills`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Upload failed');
  }
  return data;
}
