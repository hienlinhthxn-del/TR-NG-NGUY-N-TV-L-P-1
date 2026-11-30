export interface CloudExamAttempt {
  id: string;
  accountId?: string;
  studentCode?: string;
  roundTitle: string;
  rankTitle: string;
  studentName: string;
  grade: string;
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  completedAt: string;
  mode: 'exam' | 'practice';
}

export const SHEET_URL_STORAGE_KEY = 'tntv_google_sheet_webapp_url_v1';

// Cô giáo có thể dán link Google Apps Script Web App trực tiếp vào biến môi trường Vercel
// VITE_LEADERBOARD_SHEET_URL (hoặc dán vào hằng số bên dưới) để mọi máy học sinh tự động đồng bộ.
export const DEFAULT_SHEET_WEBHOOK_URL: string =
  (import.meta as any).env?.VITE_LEADERBOARD_SHEET_URL ||
  'https://script.google.com/macros/s/AKfycby664QOXPjh_ldvv--ISrNfUob6CklaskruYfLiEgpApJtJOKXCikqSCxj_5897R6Ad4Q/exec';

export function getSheetWebhookUrl(): string {
  try {
    const localUrl = localStorage.getItem(SHEET_URL_STORAGE_KEY)?.trim();
    if (localUrl) return localUrl;
  } catch {
    // ignore
  }
  return DEFAULT_SHEET_WEBHOOK_URL.trim();
}

export function setSheetWebhookUrl(url: string): void {
  try {
    const cleaned = url.trim();
    if (cleaned) {
      localStorage.setItem(SHEET_URL_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(SHEET_URL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function mergeExamAttempts(
  cloud: CloudExamAttempt[],
  local: CloudExamAttempt[]
): CloudExamAttempt[] {
  const map = new Map<string, CloudExamAttempt>();
  for (const item of [...cloud, ...local]) {
    if (!item || !item.id || String(item.id).startsWith('sample-hs-')) continue;
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).slice(0, 500);
}

/**
 * Fetch all student exam attempts from Google Sheets Web App (GET)
 */
export async function fetchCloudAttempts(
  urlOverride?: string
): Promise<CloudExamAttempt[]> {
  const url = (urlOverride ?? getSheetWebhookUrl()).trim();
  if (!url) return [];

  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}action=list&t=${Date.now()}`, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Không đọc được dữ liệu Google Sheets (HTTP ${res.status}).`);
  }

  const data = await res.json();
  const rows: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.attempts)
    ? data.attempts
    : [];

  return rows
    .filter((r) => r && r.id && !String(r.id).startsWith('sample-hs-'))
    .map((r) => ({
      id: String(r.id),
      accountId: r.accountId ? String(r.accountId) : undefined,
      studentCode: r.studentCode ? String(r.studentCode) : undefined,
      roundTitle: String(r.roundTitle || 'Đề ôn luyện TNTV'),
      rankTitle: String(r.rankTitle || 'Tiến Sĩ'),
      studentName: String(r.studentName || 'Học sinh'),
      grade: String(r.grade || 'Lớp 1A2'),
      score: Number(r.score) || 0,
      maxScore: Number(r.maxScore) || 300,
      correctCount: Number(r.correctCount) || 0,
      totalQuestions: Number(r.totalQuestions) || 30,
      timeSpentSeconds: Number(r.timeSpentSeconds) || 0,
      completedAt: String(r.completedAt || ''),
      mode: r.mode === 'exam' ? 'exam' : 'practice',
    }));
}

/**
 * Save a student's submitted exam attempt to Google Sheets Web App (POST text/plain to avoid CORS preflight)
 */
export async function saveAttemptToCloud(
  attempt: CloudExamAttempt,
  urlOverride?: string
): Promise<boolean> {
  const url = (urlOverride ?? getSheetWebhookUrl()).trim();
  if (!url) return false;

  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'add',
      attempt,
    }),
  });

  return res.ok;
}

export const GOOGLE_APPS_SCRIPT_CODE = `// Dán toàn bộ đoạn mã này vào Google Sheets -> Tiện ích mở rộng -> Apps Script
// Sau đó bấm: Triển khai (Deploy) -> Tùy chọn triển khai mới -> Ứng dụng web (Web app)
// - Thực thi dưới dạng: Tôi (Me)
// - Ai có quyền truy cập: Bất kỳ ai (Anyone)

const SHEET_NAME = 'BangVang';

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      'id', 'accountId', 'studentCode', 'studentName', 'grade',
      'roundTitle', 'rankTitle', 'score', 'maxScore',
      'correctCount', 'totalQuestions', 'timeSpentSeconds', 'completedAt', 'mode'
    ]);
  }
  return sheet;
}

function doGet(e) {
  const sheet = getOrCreateSheet();
  const values = sheet.getDataRange().getValues();
  const attempts = [];
  for (let i = values.length - 1; i >= 1; i--) {
    const r = values[i];
    if (!r[0]) continue;
    attempts.push({
      id: String(r[0]),
      accountId: String(r[1] || ''),
      studentCode: String(r[2] || ''),
      studentName: String(r[3] || ''),
      grade: String(r[4] || ''),
      roundTitle: String(r[5] || ''),
      rankTitle: String(r[6] || ''),
      score: Number(r[7] || 0),
      maxScore: Number(r[8] || 300),
      correctCount: Number(r[9] || 0),
      totalQuestions: Number(r[10] || 30),
      timeSpentSeconds: Number(r[11] || 0),
      completedAt: String(r[12] || ''),
      mode: String(r[13] || 'practice')
    });
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, attempts: attempts }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const a = payload.attempt || payload;
    const sheet = getOrCreateSheet();
    sheet.appendRow([
      a.id || ('attempt-' + Date.now()),
      a.accountId || '',
      a.studentCode || '',
      a.studentName || '',
      a.grade || '',
      a.roundTitle || '',
      a.rankTitle || '',
      Number(a.score || 0),
      Number(a.maxScore || 300),
      Number(a.correctCount || 0),
      Number(a.totalQuestions || 30),
      Number(a.timeSpentSeconds || 0),
      a.completedAt || '',
      a.mode || 'practice'
    ]);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
