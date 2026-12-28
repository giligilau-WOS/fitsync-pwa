import { BodyMetricEntry, CardioEntry } from '../types/fitness';

export type ScanResult =
  | {
      kind: 'cardio';
      data: Partial<CardioEntry>;
      confidenceNote: string;
    }
  | {
      kind: 'body';
      data: Partial<BodyMetricEntry>;
      confidenceNote: string;
    };

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({ base64, mimeType: file.type || 'image/jpeg' });
    };
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.readAsDataURL(file);
  });
}

/**
 * Send Apple Watch workout summary screenshot or OKOK smart scale screenshot
 * to Gemini 2.5 Flash Vision API for structured JSON extraction.
 */
export async function analyzeScreenshotWithGemini(
  file: File,
  apiKey: string,
): Promise<ScanResult> {
  if (!apiKey.trim()) {
    throw new Error('請先至設定頁填入您的 Gemini API Key，即可啟用截圖自動辨識。');
  }

  const { base64, mimeType } = await fileToBase64(file);

  const today = new Date().toISOString().slice(0, 10);
  const prompt = `你是一個專業的健身數據 OCR 辨識助理。請分析這張截圖，判斷它屬於「有氧運動紀錄 (Apple Watch / 健身 App)」還是「體重體組成數據 (OKOK 智能體重計)」。
請嚴格只回傳合法 JSON，不要加上 markdown code fence 或任何多餘文字。

若為有氧運動截圖，回傳格式：
{
  "kind": "cardio",
  "confidenceNote": "簡短中文說明辨識了哪些資訊",
  "data": {
    "date": "YYYY-MM-DD (若圖中無年份則用今天 ${today})",
    "time": "HH:mm",
    "activityType": "慢跑" | "羽球" | "室內健身車" | "橢圓機" | "其他",
    "durationMin": 數值(分鐘，例如 45),
    "activeKcal": 動態卡路里數值,
    "totalKcal": 總卡路里數值(可選),
    "avgHr": 平均心率數值(可選),
    "maxHr": 最高心率數值(可選),
    "distanceKm": 距離公里數(可選),
    "avgPace": "例如 7'05\" (可選)"
  }
}

若為體重體組成截圖，回傳格式：
{
  "kind": "body",
  "confidenceNote": "簡短中文說明辨識了哪些資訊",
  "data": {
    "date": "YYYY-MM-DD",
    "time": "HH:mm",
    "weightKg": 數值,
    "bmi": 數值,
    "bodyFatPct": 數值,
    "fatMassKg": 數值,
    "skeletalMusclePct": 數值,
    "skeletalMuscleKg": 數值,
    "muscleRatioPct": 數值,
    "muscleMassKg": 數值,
    "visceralFat": 數值,
    "waterPct": 數值,
    "waterKg": 數值,
    "bmrKcal": 數值,
    "obesityPct": 數值,
    "boneMassKg": 數值,
    "proteinPct": 數值,
    "leanBodyMassKg": 數值,
    "bodyAge": 整數
  }
}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey.trim(),
  )}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini 辨識失敗 (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const rawText: string =
    json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) {
    throw new Error('Gemini 未回傳有效辨識結果，請確認截圖清晰度。');
  }

  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as ScanResult;
  return parsed;
}
