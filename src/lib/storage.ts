import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface UploadedVideoResult {
  storage: 'SUPABASE' | 'LOCAL';
  publicUrl: string;
  objectPath: string;
}

function getSafeExtension(originalName: string, mimeType: string): string {
  const extFromName = path.extname(originalName).toLowerCase();
  if (['.mp4', '.webm', '.mov', '.m4v'].includes(extFromName)) {
    return extFromName;
  }
  if (mimeType === 'video/webm') return '.webm';
  if (mimeType === 'video/quicktime') return '.mov';
  return '.mp4';
}

export async function uploadShortVideoBuffer(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  sellerId: string;
  requestOrigin: string;
}): Promise<UploadedVideoResult> {
  const ext = getSafeExtension(params.originalName, params.mimeType);
  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const objectPath = `${params.sellerId}/${fileName}`;

  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'short-videos';

  if (supabaseUrl && serviceKey) {
    const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': params.mimeType || 'video/mp4',
        'x-upsert': 'true',
      },
      body: new Uint8Array(params.buffer),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Supabase Storage upload failed (${res.status}): ${errText}`);
    }

    const publicUrl = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
    return {
      storage: 'SUPABASE',
      publicUrl,
      objectPath,
    };
  }

  // Fallback to local uploads/ folder when SUPABASE_SERVICE_ROLE_KEY is not configured yet
  const targetDir = path.resolve(process.cwd(), 'uploads', 'short-videos', params.sellerId);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), params.buffer);

  return {
    storage: 'LOCAL',
    publicUrl: `${params.requestOrigin}/uploads/short-videos/${params.sellerId}/${fileName}`,
    objectPath,
  };
}
