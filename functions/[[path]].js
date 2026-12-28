export async function onRequest(context) {
  const { request, env, params } = context;
  const segments = params.path || [];
  const rawPath = segments.join('/');
  let alias = '';
  try {
    alias = decodeURIComponent(rawPath).trim().toLowerCase();
  } catch (_) {
    return serveErrorPage(context, '404.html', 404);
  }

  // Biarkan file statis & halaman utama dashboard tetap dilayani oleh Cloudflare Pages
  if (
    !alias ||
    alias === 'index.html' ||
    alias === '404.html' ||
    alias === '500.html' ||
    alias.startsWith('assets/') ||
    alias === 'robots.txt' ||
    alias === 'favicon.ico'
  ) {
    return context.next();
  }

  // Validasi format alias
  if (!/^[a-z0-9\-_]+$/i.test(alias)) {
    return serveErrorPage(context, '404.html', 404);
  }

  // Cek cache edge singkat (60 detik) agar tidak membebani kuota GAS
  const cache = caches.default;
  const cacheKey = new Request(`https://cache.internal/sl-v2/${alias}`);
  let linkData = null;

  try {
    const cached = await cache.match(cacheKey);
    if (cached) linkData = await cached.json();
  } catch (_) {}

  if (!linkData) {
    if (!env.GAS_SHORTLINK_URL) {
      return serveErrorPage(context, '500.html', 500);
    }

    const ref = request.headers.get('Referer') || '';
    const ua = request.headers.get('User-Agent') || '';
    const gasUrl =
      `${env.GAS_SHORTLINK_URL}?action=resolve` +
      `&alias=${encodeURIComponent(alias)}` +
      `&key=${encodeURIComponent(env.GAS_READ_KEY || '')}` +
      `&ref=${encodeURIComponent(ref)}` +
      `&ua=${encodeURIComponent(ua)}`;

    let data = null;
    try {
      const res = await fetch(gasUrl, { cf: { cacheTtl: 0 } });
      if (!res.ok) return serveErrorPage(context, '502.html', 502);
      data = await res.json();
    } catch (_) {
      return serveErrorPage(context, '502.html', 502);
    }

    if (!data || !data.ok || !data.target_url) {
      return serveErrorPage(context, '404.html', 404);
    }

    if (!/^https?:\/\//i.test(data.target_url)) {
      return serveErrorPage(context, '400.html', 400);
    }

    linkData = {
      alias: data.alias || alias,
      title: data.title || alias,
      target_url: data.target_url,
      mode: data.mode === 'direct' ? 'direct' : 'splash'
    };

    try {
      const cacheRes = new Response(JSON.stringify(linkData), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=15'
        }
      });
      context.waitUntil(cache.put(cacheKey, cacheRes));
    } catch (_) {}
  }

  // Mode DIRECT: langsung 302 redirect
  if (linkData.mode === 'direct') {
    return Response.redirect(linkData.target_url, 302);
  }

  // Mode SPLASH (default): halaman transisi sesuai UI caringsoulsc.my.id
  return renderSplashPage(linkData);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSplashPage(link) {
  let host = link.target_url;
  try { host = new URL(link.target_url).hostname; } catch (_) {}

  const safeUrl = escapeHtml(link.target_url);
  const safeHost = escapeHtml(host);
  const safeAlias = escapeHtml(link.alias);
  const safeTitle = escapeHtml(link.title || link.alias);

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mengalihkan ke ${safeHost} — Short Link Kelas C</title>
  <link rel="icon" href="/favicon.ico?v=6" sizes="any" />
  <link rel="icon" type="image/png" sizes="256x256" href="/assets/favicon-shortlink.png?v=6" />
  <link rel="apple-touch-icon" href="/assets/favicon-shortlink.png?v=6" />
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css" />
</head>
<body class="bg-sky-50 text-slate-800 min-h-screen flex flex-col">
  <header class="bg-white/95 backdrop-blur border-b border-slate-200/80 h-[72px]">
    <div class="max-w-4xl mx-auto px-4 h-full flex items-center justify-between gap-3">
      <a href="https://caringsoulsc.my.id/" class="flex items-center gap-3 min-w-0">
        <div class="w-10 h-10 rounded-xl bg-sky-700 p-1.5 flex items-center justify-center overflow-hidden flex-shrink-0 shadow-sm">
          <img src="https://i.ibb.co.com/PGp4YX1c/25-20260210-175705-0000.png" alt="Logo" class="w-full h-full object-contain" />
        </div>
        <div class="min-w-0">
          <span class="block font-bold text-slate-900 text-sm sm:text-base tracking-tight truncate leading-tight">
            Short Link Kelas C
          </span>
          <p class="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
            Ilmu Keperawatan S1 &middot; FITKes Unjani
          </p>
        </div>
      </a>
      <a href="/" class="text-xs font-semibold px-3 py-2 rounded-xl bg-slate-50 hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 transition">
        Kelola Link
      </a>
    </div>
  </header>

  <main class="flex-1 flex items-center justify-center p-4">
    <div class="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 text-center">
      <div class="mx-auto w-14 h-14 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center mb-4">
        <i class="fa-solid fa-link text-sky-600 text-xl"></i>
      </div>

      <span class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-100 mb-3">
        <i class="fa-solid fa-shield-halved text-[10px]"></i>
        s.caringsoulsc.my.id/${safeAlias}
      </span>

      <h1 class="text-xl font-bold text-slate-900">${safeTitle}</h1>
      <p class="text-sm text-slate-500 mt-2">
        Kamu akan diarahkan otomatis ke <span class="font-semibold text-slate-700">${safeHost}</span> dalam
        <span id="countdown" class="font-bold text-sky-600">20</span> detik.
      </p>

      <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-5">
        <div id="bar" class="h-full bg-sky-600 transition-all ease-linear" style="width: 100%"></div>
      </div>

      <div class="mt-6 flex flex-col sm:flex-row gap-2.5">
        <a href="${safeUrl}" rel="noopener noreferrer"
           class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold transition">
          <span>Lanjut Sekarang</span>
          <i class="fa-solid fa-arrow-up-right-from-square text-xs"></i>
        </a>
        <a href="https://caringsoulsc.my.id"
           class="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-sm font-medium transition">
          Batal
        </a>
      </div>

      <p class="text-[11px] text-slate-400 mt-5 truncate" title="${safeUrl}">
        Tujuan: ${safeUrl}
      </p>
    </div>
  </main>

  <footer class="bg-slate-900 text-slate-400 py-5 border-t border-slate-800 text-center text-xs">
    &copy; 2026 Sistem Informasi Kelas C &middot; FITKes Unjani
  </footer>

  <script>
    const target = ${JSON.stringify(link.target_url)};
    let sec = 20;
    const cd = document.getElementById('countdown');
    const bar = document.getElementById('bar');
    requestAnimationFrame(() => {
      bar.style.transitionDuration = '20s';
      bar.style.width = '0%';
    });
    const timer = setInterval(() => {
      sec--;
      if (sec <= 0) {
        clearInterval(timer);
        window.location.replace(target);
      } else {
        cd.textContent = sec;
      }
    }, 1000);
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

async function serveErrorPage(context, fileName, status) {
  try {
    const assetRes = await context.env.ASSETS.fetch(new Request(`https://assets.local/${fileName}`));
    if (assetRes.ok) {
      const html = await assetRes.text();
      return new Response(html, {
        status,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
  } catch (_) {}
  return new Response(`Error ${status}`, { status });
}
