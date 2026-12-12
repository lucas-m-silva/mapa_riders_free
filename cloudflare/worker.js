/**
 * Cloudflare Worker para upload seguro no R2 (Bucket: mapa-riders-free)
 *
 * Bindings necessários no Cloudflare Dashboard:
 * - R2 Bucket Binding: variável `BUCKET` -> bucket `mapa-riders-free`
 * - Environment Variable (Secret): `SIGNING_SECRET` (qualquer string aleatória)
 * - Environment Variable: `R2_PUBLIC_URL` -> https://pub-3d8ba26f1577442b84a21fef0908df33.r2.dev
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

async function signPayload(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const secret = env.SIGNING_SECRET;
    if (!secret) {
      return new Response('Worker sem SIGNING_SECRET configurado', {
        status: 500,
        headers: CORS_HEADERS,
      });
    }
    const publicBase = (
      env.R2_PUBLIC_URL || 'https://pub-3d8ba26f1577442b84a21fef0908df33.r2.dev'
    ).replace(/\/$/, '');

    // 1. Gera URL pré-assinada de upload (POST /presign ou POST /)
    if (request.method === 'POST' && (url.pathname === '/presign' || url.pathname === '/')) {
      try {
        const { fileName, contentType, folder = 'trips' } = await request.json();
        const safeFolder = ['trips', 'places', 'avatars'].includes(folder) ? folder : 'trips';
        const cleanName = String(fileName || 'foto.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
        const r2Key = `${safeFolder}/${Date.now()}-${cleanName}`;
        const exp = Date.now() + 10 * 60 * 1000; // 10 minutos
        const ct = String(contentType || 'image/jpeg');

        const sig = await signPayload(secret, `${r2Key}|${ct}|${exp}`);
        const uploadUrl =
          `${url.origin}/upload?key=${encodeURIComponent(r2Key)}` +
          `&ct=${encodeURIComponent(ct)}&exp=${exp}&sig=${sig}`;

        return new Response(
          JSON.stringify({
            uploadUrl,
            r2Key,
            publicUrl: `${publicBase}/${r2Key}`,
          }),
          {
            status: 200,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          }
        );
      } catch (err) {
        return new Response(JSON.stringify({ error: 'Payload inválido' }), {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
    }

    // 2. Recebe o arquivo via PUT e grava no R2
    if (request.method === 'PUT' && url.pathname === '/upload') {
      const r2Key = url.searchParams.get('key') || '';
      const ct = url.searchParams.get('ct') || 'application/octet-stream';
      const exp = Number(url.searchParams.get('exp') || 0);
      const sig = url.searchParams.get('sig') || '';

      if (!r2Key || !exp || Date.now() > exp) {
        return new Response('Link expirado ou inválido', { status: 403, headers: CORS_HEADERS });
      }

      const expectedSig = await signPayload(secret, `${r2Key}|${ct}|${exp}`);
      if (sig !== expectedSig) {
        return new Response('Assinatura inválida', { status: 403, headers: CORS_HEADERS });
      }

      await env.BUCKET.put(r2Key, request.body, {
        httpMetadata: { contentType: ct },
      });

      return new Response(JSON.stringify({ ok: true, r2Key }), {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    return new Response('Mapa Riders Free R2 Upload Worker', {
      status: 200,
      headers: CORS_HEADERS,
    });
  },
};
