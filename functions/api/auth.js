export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env.ADMIN_PASSWORD) {
      return jsonResponse(
        { ok: false, error: "Variável ADMIN_PASSWORD não configurada na Cloudflare Pages." },
        500
      );
    }

    const body = await request.json().catch(() => null);
    const password = body && typeof body.password === "string" ? body.password : "";

    if (!password || password !== env.ADMIN_PASSWORD) {
      return jsonResponse({ ok: false, error: "Senha incorreta." }, 401);
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || "Erro interno." }, 500);
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
