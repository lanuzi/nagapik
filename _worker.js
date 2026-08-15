/**
 * _worker.js
 * Cloudflare Pages - Advanced Mode (Functions)
 *
 * Binding yang dibutuhkan (Settings > Functions > KV namespace bindings):
 *   - Variable name : REDIRECT_KV
 *   - KV namespace  : (pilih/buat namespace KV kamu)
 *
 * KV Keys yang digunakan:
 *   - APP_CONFIG   -> { "domains": string[], "whatsapp": string[] }
 *   - ADMIN_CREDS  -> { "username": string, "password": string }
 *
 * Endpoint API:
 *   GET  /api/public-config   -> data publik (domains + whatsapp)
 *   POST /api/login           -> { username, password } -> { token }
 *   GET  /api/get-config      -> data konfigurasi lengkap (admin)
 *   POST /api/update-config   -> simpan { domains, whatsapp }
 */

// ---------------------------------------------------------------------------
// Helper: CORS & Response
// ---------------------------------------------------------------------------

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function handleOptions() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

// ---------------------------------------------------------------------------
// Helper: KV safe read/write
// ---------------------------------------------------------------------------

async function safeGetJSON(env, key, fallback) {
  try {
    if (!env || !env.REDIRECT_KV) {
      return fallback;
    }
    const raw = await env.REDIRECT_KV.get(key);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw);
    return parsed;
  } catch (err) {
    // KV tidak terhubung / data corrupt / parse gagal -> gunakan fallback
    return fallback;
  }
}

async function safePutJSON(env, key, value) {
  if (!env || !env.REDIRECT_KV) {
    throw new Error("KV Namespace 'REDIRECT_KV' tidak terhubung/di-bind.");
  }
  await env.REDIRECT_KV.put(key, JSON.stringify(value));
}

function normalizeConfig(raw) {
  const domains =
    raw && Array.isArray(raw.domains) ? raw.domains.filter((d) => typeof d === "string") : [];
  const whatsapp =
    raw && Array.isArray(raw.whatsapp) ? raw.whatsapp.filter((w) => typeof w === "string") : [];
  return { domains, whatsapp };
}

// ---------------------------------------------------------------------------
// Handlers: API
// ---------------------------------------------------------------------------

async function handlePublicConfig(env) {
  try {
    const raw = await safeGetJSON(env, "APP_CONFIG", { domains: [], whatsapp: [] });
    const config = normalizeConfig(raw);
    return jsonResponse(config, 200);
  } catch (err) {
    // Bahkan jika terjadi error tak terduga, tetap kembalikan default agar publik tidak crash
    return jsonResponse({ domains: [], whatsapp: [] }, 200);
  }
}

async function handleLogin(request, env) {
  try {
    let body;
    try {
      body = await request.json();
    } catch (parseErr) {
      return jsonResponse({ success: false, message: "Format request tidak valid (bukan JSON)." }, 400);
    }

    const username = (body && body.username ? String(body.username) : "").trim();
    const password = (body && body.password ? String(body.password) : "").trim();

    if (!username || !password) {
      return jsonResponse({ success: false, message: "Username dan password wajib diisi." }, 400);
    }

    // Ambil kredensial dari KV, fallback ke default jika tidak ada / KV bermasalah
    const creds = await safeGetJSON(env, "ADMIN_CREDS", {
      username: "admin",
      password: "adminpassword",
    });

    const validUsername = creds && creds.username ? String(creds.username) : "admin";
    const validPassword = creds && creds.password ? String(creds.password) : "adminpassword";

    if (username === validUsername && password === validPassword) {
      // Token sederhana berbasis base64 (bukan JWT, cukup untuk proteksi ringan sisi client)
      const payload = `${username}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      const token = btoa(payload);
      return jsonResponse(
        { success: true, message: "Login berhasil.", token },
        200
      );
    }

    return jsonResponse({ success: false, message: "Username atau password salah." }, 401);
  } catch (err) {
    return jsonResponse(
      { success: false, message: "Terjadi kesalahan pada server saat login: " + err.message },
      500
    );
  }
}

async function handleGetConfig(env) {
  try {
    const raw = await safeGetJSON(env, "APP_CONFIG", { domains: [], whatsapp: [] });
    const config = normalizeConfig(raw);
    return jsonResponse({ success: true, config }, 200);
  } catch (err) {
    return jsonResponse(
      { success: false, message: "Gagal memuat konfigurasi: " + err.message, config: { domains: [], whatsapp: [] } },
      500
    );
  }
}

async function handleUpdateConfig(request, env) {
  try {
    let body;
    try {
      body = await request.json();
    } catch (parseErr) {
      return jsonResponse({ success: false, message: "Format request tidak valid (bukan JSON)." }, 400);
    }

    const config = normalizeConfig(body);

    await safePutJSON(env, "APP_CONFIG", config);

    return jsonResponse(
      { success: true, message: "Konfigurasi berhasil disimpan.", config },
      200
    );
  } catch (err) {
    return jsonResponse(
      { success: false, message: "Gagal menyimpan konfigurasi: " + err.message },
      500
    );
  }
}

// ---------------------------------------------------------------------------
// Router utama
// ---------------------------------------------------------------------------

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const { pathname } = url;

      // Preflight CORS untuk semua endpoint /api/*
      if (request.method === "OPTIONS" && pathname.startsWith("/api/")) {
        return handleOptions();
      }

      if (pathname === "/api/public-config" && request.method === "GET") {
        return await handlePublicConfig(env);
      }

      if (pathname === "/api/login" && request.method === "POST") {
        return await handleLogin(request, env);
      }

      if (pathname === "/api/get-config" && request.method === "GET") {
        return await handleGetConfig(env);
      }

      if (pathname === "/api/update-config" && request.method === "POST") {
        return await handleUpdateConfig(request, env);
      }

      // Jika path diawali /api/ tapi tidak ada route yang cocok
      if (pathname.startsWith("/api/")) {
        return jsonResponse({ success: false, message: "Endpoint API tidak ditemukan." }, 404);
      }

      // Selain /api/*, serve static assets (index.html, login/index.html, dst)
      return env.ASSETS.fetch(request);
    } catch (err) {
      return jsonResponse(
        { success: false, message: "Internal Server Error: " + err.message },
        500
      );
    }
  },
};
