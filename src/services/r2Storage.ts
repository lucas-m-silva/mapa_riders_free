/**
 * Serviço de integração com Cloudflare R2.
 *
 * Em produção, o app nunca deve embutir chaves privadas (Secret Access Key) do R2.
 * O fluxo seguro funciona assim:
 * 1. O app solicita uma URL pré-assinada (PUT) a um Cloudflare Worker ou Supabase Edge Function.
 * 2. O app envia o arquivo diretamente para a URL pré-assinada do R2.
 * 3. A URL pública (R2.dev ou domínio customizado) é salva na tabela `trip_media` do Supabase.
 */

const R2_PUBLIC_URL = process.env.EXPO_PUBLIC_R2_PUBLIC_URL ?? '';
const UPLOAD_API_URL = process.env.EXPO_PUBLIC_UPLOAD_API_URL ?? '';

export interface PresignedUploadResponse {
  uploadUrl: string;
  r2Key: string;
  publicUrl: string;
}

export const isR2Configured = Boolean(R2_PUBLIC_URL && UPLOAD_API_URL);

export async function requestR2PresignedUrl(
  fileName: string,
  contentType: string,
  folder: 'trips' | 'places' | 'avatars' | 'covers' = 'trips'
): Promise<PresignedUploadResponse> {
  if (!UPLOAD_API_URL) {
    throw new Error('EXPO_PUBLIC_UPLOAD_API_URL não configurada.');
  }

  const response = await fetch(UPLOAD_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, contentType, folder }),
  });

  if (!response.ok) {
    throw new Error(`Falha ao gerar URL pré-assinada R2 (${response.status})`);
  }

  return (await response.json()) as PresignedUploadResponse;
}

export async function uploadFileToR2(
  fileUri: string,
  fileName: string,
  contentType: string,
  folder: 'trips' | 'places' | 'avatars' | 'covers' = 'trips'
): Promise<{ r2Key: string; publicUrl: string }> {
  const { uploadUrl, r2Key, publicUrl } = await requestR2PresignedUrl(
    fileName,
    contentType,
    folder
  );

  const fileBlob = await (await fetch(fileUri)).blob();

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: fileBlob,
  });

  if (!uploadRes.ok) {
    throw new Error(`Falha no upload para Cloudflare R2 (${uploadRes.status})`);
  }

  return {
    r2Key,
    publicUrl: publicUrl || `${R2_PUBLIC_URL.replace(/\/$/, '')}/${r2Key}`,
  };
}
