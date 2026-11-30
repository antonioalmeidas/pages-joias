export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/auth" && request.method === "POST") {
      return handleAuth(request, env);
    }

    if (url.pathname === "/api/upload" && request.method === "POST") {
      return handleManage(request, env, "create");
    }

    if (url.pathname === "/api/manage" && request.method === "POST") {
      return handleManage(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};

async function handleAuth(request, env) {
  try {
    if (!env.ADMIN_PASSWORD) {
      return jsonResponse(
        { ok: false, error: "Variável ADMIN_PASSWORD não configurada na Cloudflare." },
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

async function handleManage(request, env, forcedAction = "") {
  try {
    if (!env.ADMIN_PASSWORD) {
      return jsonResponse(
        { ok: false, error: "Variável ADMIN_PASSWORD não configurada na Cloudflare." },
        500
      );
    }
    if (!env.GITHUB_TOKEN) {
      return jsonResponse(
        { ok: false, error: "Variável GITHUB_TOKEN não configurada na Cloudflare." },
        500
      );
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return jsonResponse({ ok: false, error: "Corpo da requisição inválido." }, 400);
    }

    if (!body.password || body.password !== env.ADMIN_PASSWORD) {
      return jsonResponse({ ok: false, error: "Senha incorreta." }, 401);
    }

    const action = forcedAction || String(body.action || "create").toLowerCase();
    const owner = env.GITHUB_OWNER || "antonioalmeidas";
    const repo = env.GITHUB_REPO || "pages-joias";
    const branch = env.GITHUB_BRANCH || "main";
    const ghHeaders = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "folheados-catalog-uploader",
      "X-GitHub-Api-Version": "2022-11-28"
    };

    // 1. Ler catalogo.json atual em public/data/catalogo.json e head commit da branch
    const refData = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${branch}`,
      { headers: ghHeaders }
    );
    const latestCommitSha = refData.object.sha;

    const commitData = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/commits/${latestCommitSha}`,
      { headers: ghHeaders }
    );
    const baseTreeSha = commitData.tree.sha;

    const catFile = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/public/data/catalogo.json?ref=${branch}`,
      { headers: ghHeaders }
    );
    const catalog = JSON.parse(decodeBase64Utf8(catFile.content));
    const treeEntries = [];
    let commitMessage = "";
    let resultItem = null;

    if (action === "delete") {
      const targetRef = String(body.ref || "").trim().toUpperCase();
      const idx = catalog.findIndex((x) => String(x.ref).trim().toUpperCase() === targetRef);
      if (idx === -1) {
        return jsonResponse({ ok: false, error: `Peça ${targetRef} não encontrada.` }, 404);
      }

      const [removed] = catalog.splice(idx, 1);
      await queueUnusedImageDeletions([removed.model, removed.studio], catalog, {
        owner,
        repo,
        branch,
        ghHeaders,
        treeEntries
      });

      commitMessage = `Remove ${removed.ref} - ${removed.name}`;
      resultItem = removed;
    } else if (action === "update") {
      const originalRef = String(body.originalRef || "").trim().toUpperCase();
      const idx = catalog.findIndex((x) => String(x.ref).trim().toUpperCase() === originalRef);
      if (idx === -1) {
        return jsonResponse({ ok: false, error: `Peça ${originalRef} não encontrada.` }, 404);
      }

      const existing = catalog[idx];
      const item = body.item || {};
      const ref = String(item.ref || "").trim().toUpperCase();
      const name = String(item.name || "").trim();
      const mat = String(item.mat || "").trim();
      const cat = String(item.cat || "").trim();
      const modelB64 = String(body.modelImageBase64 || "").trim();
      const studioB64 = String(body.studioImageBase64 || "").trim();
      const keepExistingModel = Boolean(body.keepExistingModel);
      const keepExistingStudio = Boolean(body.keepExistingStudio);

      if (!ref || !name || !mat || !cat) {
        return jsonResponse(
          { ok: false, error: "Preencha código REF., descrição, categoria e material." },
          400
        );
      }

      const duplicate = catalog.some(
        (x, i) => i !== idx && String(x.ref).trim().toUpperCase() === ref
      );
      if (duplicate) {
        return jsonResponse(
          { ok: false, error: `Já existe outra peça com o código ${ref}.` },
          409
        );
      }

      const slug = makeSlug(ref);
      const suffix = Date.now().toString().slice(-4);
      let modelRel = keepExistingModel ? existing.model || "" : "";
      let studioRel = keepExistingStudio ? existing.studio || "" : "";

      if (modelB64) {
        modelRel = `img/${slug}-${suffix}-modelo.jpg`;
        const blob = await createBlob(owner, repo, ghHeaders, modelB64, "base64");
        treeEntries.push({ path: `public/${modelRel}`, mode: "100644", type: "blob", sha: blob.sha });
      }
      if (studioB64) {
        studioRel = `img/${slug}-${suffix}-peca.jpg`;
        const blob = await createBlob(owner, repo, ghHeaders, studioB64, "base64");
        treeEntries.push({ path: `public/${studioRel}`, mode: "100644", type: "blob", sha: blob.sha });
      }

      if (!modelRel && !studioRel) {
        return jsonResponse({ ok: false, error: "A peça precisa ter pelo menos uma foto." }, 400);
      }

      const updatedItem = { ref, name, mat, cat, model: modelRel, studio: studioRel };
      catalog.splice(idx, 1);

      if (existing.cat === cat) {
        catalog.splice(idx, 0, updatedItem);
      } else {
        insertInCategory(catalog, updatedItem);
      }

      const oldUnused = [];
      if (existing.model && existing.model !== modelRel) oldUnused.push(existing.model);
      if (existing.studio && existing.studio !== studioRel) oldUnused.push(existing.studio);
      await queueUnusedImageDeletions(oldUnused, catalog, {
        owner,
        repo,
        branch,
        ghHeaders,
        treeEntries
      });

      commitMessage = `Edita ${ref} - ${name}`;
      resultItem = updatedItem;
    } else {
      // create
      const item = body.item || {};
      const ref = String(item.ref || "").trim().toUpperCase();
      const name = String(item.name || "").trim();
      const mat = String(item.mat || "").trim();
      const cat = String(item.cat || "").trim();
      const modelB64 = String(body.modelImageBase64 || "").trim();
      const studioB64 = String(body.studioImageBase64 || "").trim();

      if (!ref || !name || !mat || !cat) {
        return jsonResponse(
          { ok: false, error: "Preencha código REF., descrição, categoria e material." },
          400
        );
      }
      if (!modelB64 && !studioB64) {
        return jsonResponse({ ok: false, error: "Envie pelo menos uma foto." }, 400);
      }

      if (catalog.some((x) => String(x.ref).trim().toUpperCase() === ref)) {
        return jsonResponse(
          { ok: false, error: `Já existe uma peça cadastrada com o código ${ref}.` },
          409
        );
      }

      const slug = makeSlug(ref);
      const suffix = Date.now().toString().slice(-4);
      let modelRel = "";
      let studioRel = "";

      if (modelB64) {
        modelRel = `img/${slug}-${suffix}-modelo.jpg`;
        const blob = await createBlob(owner, repo, ghHeaders, modelB64, "base64");
        treeEntries.push({ path: `public/${modelRel}`, mode: "100644", type: "blob", sha: blob.sha });
      }
      if (studioB64) {
        studioRel = `img/${slug}-${suffix}-peca.jpg`;
        const blob = await createBlob(owner, repo, ghHeaders, studioB64, "base64");
        treeEntries.push({ path: `public/${studioRel}`, mode: "100644", type: "blob", sha: blob.sha });
      }

      const newItem = { ref, name, mat, cat, model: modelRel, studio: studioRel };
      insertInCategory(catalog, newItem);
      commitMessage = `Adiciona ${ref} - ${name}`;
      resultItem = newItem;
    }

    const catalogBlob = await createBlob(
      owner,
      repo,
      ghHeaders,
      JSON.stringify(catalog, null, 2),
      "utf-8"
    );
    treeEntries.push({
      path: "public/data/catalogo.json",
      mode: "100644",
      type: "blob",
      sha: catalogBlob.sha
    });

    const newTree = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees`,
      {
        method: "POST",
        headers: ghHeaders,
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
      }
    );

    const newCommit = await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/commits`,
      {
        method: "POST",
        headers: ghHeaders,
        body: JSON.stringify({
          message: commitMessage,
          tree: newTree.sha,
          parents: [latestCommitSha]
        })
      }
    );

    await ghFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${branch}`,
      {
        method: "PATCH",
        headers: ghHeaders,
        body: JSON.stringify({ sha: newCommit.sha })
      }
    );

    return jsonResponse({ ok: true, action, item: resultItem });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || "Erro ao atualizar no GitHub." }, 500);
  }
}

function makeSlug(ref) {
  return ref
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function insertInCategory(catalog, newItem) {
  let insertIdx = catalog.length;
  for (let idx = catalog.length - 1; idx >= 0; idx--) {
    if (catalog[idx].cat === newItem.cat) {
      insertIdx = idx + 1;
      break;
    }
  }
  catalog.splice(insertIdx, 0, newItem);
}

async function createBlob(owner, repo, ghHeaders, content, encoding) {
  return ghFetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs`, {
    method: "POST",
    headers: ghHeaders,
    body: JSON.stringify({ content, encoding })
  });
}

async function queueUnusedImageDeletions(paths, catalog, ctx) {
  for (const rel of paths) {
    if (!rel || !rel.startsWith("img/")) continue;
    const stillUsed = catalog.some((x) => x.model === rel || x.studio === rel);
    if (stillUsed) continue;
    const check = await fetch(
      `https://api.github.com/repos/${ctx.owner}/${ctx.repo}/contents/public/${rel}?ref=${ctx.branch}`,
      { headers: ctx.ghHeaders }
    );
    if (check.ok) {
      ctx.treeEntries.push({
        path: `public/${rel}`,
        mode: "100644",
        type: "blob",
        sha: null
      });
    }
  }
}

async function ghFetch(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `GitHub API erro HTTP ${res.status}`);
  }
  return data;
}

function decodeBase64Utf8(b64) {
  const clean = b64.replace(/\s/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
