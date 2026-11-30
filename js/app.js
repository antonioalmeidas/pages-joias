// Número de WhatsApp no formato DDI + DDD + número
const WHATSAPP_NUMBER = "5573981245269";

const CATS = [
  "Todas",
  "Anéis",
  "Colares & Chokers",
  "Pulseiras & Braceletes",
  "Conjuntos & Kits",
  "Brincos & Trios"
];

const ICON_ZOOM =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><line x1="16" y1="16" x2="20.5" y2="20.5"/></svg>';
const ICON_SWAP =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4.5M4 4v3.5h3.5"/><path d="M4 13a8 8 0 0 0 14.5 4.5M20 20v-3.5h-3.5"/></svg>';
const ICON_CHAT =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';

let ITEMS = [];
let activeCat = "Todas";
let globalMode = "model";
const cardModes = {};

let modalItem = null;
let modalTab = "model";

// Estado do painel admin
let adminPassword = sessionStorage.getItem("folheados_admin_pass") || "";
let photoMode = "both"; // 'both' | 'single'
let preparedModelDataUrl = "";
let preparedStudioDataUrl = "";
let preparedSingleDataUrl = "";

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCardMode(it) {
  if (globalMode === "split" && it.model && it.studio) return "split";
  const pref = cardModes[it.ref] || (globalMode === "split" ? "model" : globalMode);
  if (pref === "studio" && it.studio) return "studio";
  if (pref === "model" && it.model) return "model";
  return it.model ? "model" : "studio";
}

function toggleCard(ref, ev) {
  if (ev) ev.stopPropagation();
  const it = ITEMS.find((x) => x.ref === ref);
  if (!it || !it.model || !it.studio) return;
  const cur = getCardMode(it);
  cardModes[ref] = cur === "model" ? "studio" : "model";
  if (globalMode === "split") {
    globalMode = "model";
    syncViewButtons();
  }
  renderGrid();
}

function syncViewButtons() {
  document.querySelectorAll(".vs-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === globalMode);
  });
}

function setGlobalMode(mode) {
  globalMode = mode;
  Object.keys(cardModes).forEach((k) => delete cardModes[k]);
  syncViewButtons();
  renderGrid();
}

function renderTabs() {
  const el = document.getElementById("tabs");
  el.innerHTML = CATS.map((c) => {
    const count = c === "Todas" ? ITEMS.length : ITEMS.filter((i) => i.cat === c).length;
    const isActive = c === activeCat ? "active" : "";
    return (
      '<button type="button" class="tab ' +
      isActive +
      '" data-cat="' +
      escapeHtml(c) +
      '">' +
      escapeHtml(c) +
      " (" +
      count +
      ")</button>"
    );
  }).join("");
}

function askWhatsApp(ref, btn) {
  const it = ITEMS.find((x) => x.ref === ref);
  if (!it) return;
  const curMode = getCardMode(it);
  const relImg = curMode === "studio" && it.studio ? it.studio : it.model || it.studio;
  let imgLink = "";
  if (relImg && !relImg.startsWith("data:") && window.location.protocol.startsWith("http")) {
    imgLink = "\nFoto: " + new URL(relImg, window.location.href).href;
  }
  const txt =
    "Olá! Gostaria de consultar o valor e disponibilidade da peça:\n*" +
    it.ref +
    "* — " +
    it.name +
    (it.mat ? " (" + it.mat + ")" : "") +
    imgLink;

  if (WHATSAPP_NUMBER) {
    window.open(
      "https://wa.me/" + WHATSAPP_NUMBER.replace(/\D/g, "") + "?text=" + encodeURIComponent(txt),
      "_blank"
    );
    return;
  }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(txt)
      .then(() => {
        const old = btn.innerHTML;
        btn.textContent = "Mensagem copiada";
        showToast("Mensagem da " + it.ref + " copiada! Cole no WhatsApp.");
        setTimeout(() => {
          btn.innerHTML = old;
        }, 1800);
      })
      .catch(() => showToast("Envie o código " + it.ref + " no WhatsApp!"));
  } else {
    showToast("Envie o código " + it.ref + " no WhatsApp!");
  }
}

function openModal(ref) {
  modalItem = ITEMS.find((x) => x.ref === ref);
  if (!modalItem) return;
  document.getElementById("mRef").textContent = modalItem.ref;
  document.getElementById("mRefFoot").textContent = modalItem.ref;
  document.getElementById("mTitle").textContent = modalItem.name;
  document.getElementById("mMat").textContent = modalItem.mat;
  document.getElementById("mCopyBtn").onclick = function () {
    askWhatsApp(modalItem.ref, this);
  };
  modalTab =
    modalItem.model && modalItem.studio
      ? getCardMode(modalItem)
      : modalItem.model
      ? "model"
      : "studio";
  renderModal();
  document.getElementById("modalBg").classList.add("open");
}

function closeModal() {
  document.getElementById("modalBg").classList.remove("open");
}

function renderModal() {
  const tabs = document.getElementById("mTabs");
  const media = document.getElementById("mMedia");
  let btns = "";
  if (modalItem.model) {
    btns +=
      '<button type="button" class="m-tab ' +
      (modalTab === "model" ? "active" : "") +
      '" data-mtab="model">Na Modelo</button>';
  }
  if (modalItem.studio) {
    btns +=
      '<button type="button" class="m-tab ' +
      (modalTab === "studio" ? "active" : "") +
      '" data-mtab="studio">Só a Peça</button>';
  }
  if (modalItem.model && modalItem.studio) {
    btns +=
      '<button type="button" class="m-tab ' +
      (modalTab === "pair" ? "active" : "") +
      '" data-mtab="pair">Comparar Lado a Lado</button>';
  }
  tabs.innerHTML = btns;
  media.className = "modal-media" + (modalTab === "pair" ? " pair" : "");
  if (modalTab === "pair") {
    media.innerHTML =
      '<img src="' +
      escapeHtml(modalItem.model) +
      '" alt=""><img src="' +
      escapeHtml(modalItem.studio) +
      '" alt="">';
  } else {
    const src = modalTab === "studio" && modalItem.studio ? modalItem.studio : modalItem.model;
    media.innerHTML = '<img src="' + escapeHtml(src) + '" alt="">';
  }
}

function renderGrid() {
  const q = document.getElementById("search").value.toLowerCase().trim();
  const filtered = ITEMS.filter((i) => {
    const okCat = activeCat === "Todas" || i.cat === activeCat;
    const okQ =
      !q ||
      i.name.toLowerCase().includes(q) ||
      i.ref.toLowerCase().includes(q) ||
      i.mat.toLowerCase().includes(q);
    return okCat && okQ;
  });

  document.getElementById("countInfo").textContent =
    filtered.length + " peça" + (filtered.length === 1 ? "" : "s");

  if (!filtered.length) {
    document.getElementById("grid").innerHTML =
      '<div class="empty-state">Nenhuma peça encontrada para essa busca.</div>';
    return;
  }

  document.getElementById("grid").innerHTML = filtered
    .map((i) => {
      const mode = getCardMode(i);
      const hasPair = !!(i.model && i.studio);
      const safeRef = escapeHtml(i.ref);
      const safeName = escapeHtml(i.name);
      const safeMat = escapeHtml(i.mat);

      let imgHtml = "";
      let boxClass = "img-box";
      if (mode === "split" && hasPair) {
        boxClass += " split";
        imgHtml =
          '<div class="half"><img src="' +
          escapeHtml(i.model) +
          '" alt="' +
          safeName +
          ' na modelo" loading="lazy"></div>' +
          '<div class="half studio"><img src="' +
          escapeHtml(i.studio) +
          '" alt="' +
          safeName +
          ' só a peça" loading="lazy"></div>';
      } else {
        if (mode === "studio") boxClass += " studio-mode";
        const src = mode === "studio" ? i.studio : i.model;
        const swapBtn = hasPair
          ? '<button type="button" class="icon-btn swap-btn ' +
            (mode === "studio" ? "is-studio" : "") +
            '" data-action="swap" data-ref="' +
            safeRef +
            '" title="' +
            (mode === "model" ? "Ver só a peça" : "Ver na modelo") +
            '" aria-label="Alternar foto">' +
            ICON_SWAP +
            "</button>"
          : "";
        imgHtml =
          '<img src="' + escapeHtml(src) + '" alt="' + safeName + '" loading="lazy">' + swapBtn;
      }

      return (
        '<div class="card">' +
        '<div class="' +
        boxClass +
        '" data-action="' +
        (hasPair ? "swap" : "zoom") +
        '" data-ref="' +
        safeRef +
        '">' +
        '<button type="button" class="icon-btn zoom-btn" data-action="zoom" data-ref="' +
        safeRef +
        '" title="Ampliar" aria-label="Ampliar">' +
        ICON_ZOOM +
        "</button>" +
        imgHtml +
        "</div>" +
        '<div class="body">' +
        '<div><div class="title"><span class="ref-inline">' +
        safeRef +
        "</span>" +
        safeName +
        '</div><div class="mat">' +
        safeMat +
        "</div></div>" +
        '<div class="actions">' +
        '<button type="button" class="btn" data-action="wa" data-ref="' +
        safeRef +
        '">' +
        ICON_CHAT +
        " Consultar no WhatsApp</button>" +
        (hasPair
          ? '<button type="button" class="btn-alt" data-action="zoom" data-ref="' +
            safeRef +
            '">2 fotos</button>'
          : "") +
        "</div>" +
        "</div>" +
        "</div>"
      );
    })
    .join("");
}

// ============================================================================
// ADMIN / UPLOAD DE NOVAS PEÇAS
// ============================================================================
function getNextRefSuggestion() {
  let maxNum = 0;
  ITEMS.forEach((it) => {
    const m = String(it.ref).match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return "REF. " + String(maxNum + 1).padStart(2, "0");
}

function openAdminModal() {
  document.getElementById("authError").textContent = "";
  document.getElementById("uploadError").textContent = "";
  document.getElementById("uploadSuccess").textContent = "";
  if (adminPassword) {
    showUploadStep();
  } else {
    showAuthStep();
  }
  document.getElementById("adminModalBg").classList.add("open");
}

function closeAdminModal() {
  document.getElementById("adminModalBg").classList.remove("open");
}

function showAuthStep() {
  document.getElementById("authForm").hidden = false;
  document.getElementById("uploadForm").hidden = true;
  document.getElementById("adminModalTitle").textContent = "Acesso do lojista";
  setTimeout(() => document.getElementById("adminPass").focus(), 60);
}

function showUploadStep() {
  document.getElementById("authForm").hidden = true;
  document.getElementById("uploadForm").hidden = false;
  document.getElementById("adminModalTitle").textContent = "Adicionar nova peça";
  const refInput = document.getElementById("upRef");
  if (!refInput.value.trim()) {
    refInput.value = getNextRefSuggestion();
  }
}

function setPhotoMode(mode) {
  photoMode = mode;
  document.querySelectorAll(".pm-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.pm === mode);
  });
  document.getElementById("bothPhotosBox").hidden = mode !== "both";
  document.getElementById("singlePhotoBox").hidden = mode !== "single";
}

function compressImageFile(file, maxDim = 1061, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagem não suportado."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleImageInput(fileInput, previewId, labelId, setter) {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  const lbl = document.getElementById(labelId);
  const prev = document.getElementById(previewId);
  lbl.textContent = "Otimizando imagem...";
  try {
    const dataUrl = await compressImageFile(file);
    setter(dataUrl);
    prev.src = dataUrl;
    prev.hidden = false;
    lbl.textContent = file.name;
  } catch (err) {
    lbl.textContent = err.message || "Erro na imagem";
    setter("");
  }
}

function resetUploadPreviews() {
  preparedModelDataUrl = "";
  preparedStudioDataUrl = "";
  preparedSingleDataUrl = "";
  ["upModelFile", "upStudioFile", "upSingleFile"].forEach((id) => {
    document.getElementById(id).value = "";
  });
  ["upModelPreview", "upStudioPreview", "upSinglePreview"].forEach((id) => {
    const el = document.getElementById(id);
    el.hidden = true;
    el.src = "";
  });
  document.getElementById("upModelLabel").textContent = "Toque para selecionar";
  document.getElementById("upStudioLabel").textContent = "Toque para selecionar";
  document.getElementById("upSingleLabel").textContent = "Toque para escolher a imagem";
}

function setupEventListeners() {
  document.getElementById("tabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab");
    if (!btn) return;
    activeCat = btn.dataset.cat;
    renderTabs();
    renderGrid();
  });

  document.querySelectorAll(".vs-btn").forEach((btn) => {
    btn.addEventListener("click", () => setGlobalMode(btn.dataset.mode));
  });

  document.getElementById("search").addEventListener("input", renderGrid);

  document.getElementById("grid").addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    const ref = target.dataset.ref;
    if (action === "zoom") {
      e.stopPropagation();
      openModal(ref);
    } else if (action === "swap") {
      toggleCard(ref, e);
    } else if (action === "wa") {
      askWhatsApp(ref, target);
    }
  });

  document.getElementById("mTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mtab]");
    if (!btn) return;
    modalTab = btn.dataset.mtab;
    renderModal();
  });

  document.getElementById("closeZoomBtn").addEventListener("click", closeModal);
  document.getElementById("modalBg").addEventListener("click", (e) => {
    if (e.target.id === "modalBg") closeModal();
  });

  document.getElementById("openAdminBtn").addEventListener("click", openAdminModal);
  document.getElementById("closeAdminBtn").addEventListener("click", closeAdminModal);
  document.getElementById("adminModalBg").addEventListener("click", (e) => {
    if (e.target.id === "adminModalBg") closeAdminModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeAdminModal();
    }
  });

  document.querySelectorAll(".mat-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.getElementById("upMat").value = chip.dataset.mat;
    });
  });

  document.querySelectorAll(".pm-btn").forEach((btn) => {
    btn.addEventListener("click", () => setPhotoMode(btn.dataset.pm));
  });

  document.getElementById("upModelFile").addEventListener("change", (e) => {
    handleImageInput(e.target, "upModelPreview", "upModelLabel", (v) => {
      preparedModelDataUrl = v;
    });
  });
  document.getElementById("upStudioFile").addEventListener("change", (e) => {
    handleImageInput(e.target, "upStudioPreview", "upStudioLabel", (v) => {
      preparedStudioDataUrl = v;
    });
  });
  document.getElementById("upSingleFile").addEventListener("change", (e) => {
    handleImageInput(e.target, "upSinglePreview", "upSingleLabel", (v) => {
      preparedSingleDataUrl = v;
    });
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    adminPassword = "";
    sessionStorage.removeItem("folheados_admin_pass");
    document.getElementById("adminPass").value = "";
    showAuthStep();
  });

  document.getElementById("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("authError");
    const btn = document.getElementById("authSubmitBtn");
    const pass = document.getElementById("adminPass").value;
    errEl.textContent = "";
    btn.disabled = true;
    btn.textContent = "Verificando...";
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pass })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Senha incorreta.");
      }
      adminPassword = pass;
      sessionStorage.setItem("folheados_admin_pass", pass);
      showUploadStep();
    } catch (err) {
      errEl.textContent = err.message || "Falha ao autenticar.";
    } finally {
      btn.disabled = false;
      btn.textContent = "Entrar";
    }
  });

  document.getElementById("uploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("uploadError");
    const okEl = document.getElementById("uploadSuccess");
    const btn = document.getElementById("uploadSubmitBtn");
    errEl.textContent = "";
    okEl.textContent = "";

    let ref = document.getElementById("upRef").value.trim().toUpperCase();
    if (/^\d+$/.test(ref)) ref = "REF. " + ref.padStart(2, "0");
    const cat = document.getElementById("upCat").value;
    const name = document.getElementById("upName").value.trim();
    const mat = document.getElementById("upMat").value.trim();

    let modelData = "";
    let studioData = "";
    if (photoMode === "both") {
      modelData = preparedModelDataUrl;
      studioData = preparedStudioDataUrl;
      if (!modelData || !studioData) {
        errEl.textContent = "Selecione as duas fotos (na modelo e só a peça), ou mude para 'Apenas 1 foto'.";
        return;
      }
    } else {
      if (!preparedSingleDataUrl) {
        errEl.textContent = "Selecione a foto da peça.";
        return;
      }
      const singleType = document.querySelector('input[name="singleType"]:checked').value;
      if (singleType === "model") {
        modelData = preparedSingleDataUrl;
      } else {
        studioData = preparedSingleDataUrl;
      }
    }

    btn.disabled = true;
    btn.textContent = "Publicando...";
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: adminPassword,
          item: { ref, name, mat, cat },
          modelImageBase64: modelData ? modelData.split(",")[1] : "",
          studioImageBase64: studioData ? studioData.split(",")[1] : ""
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        adminPassword = "";
        sessionStorage.removeItem("folheados_admin_pass");
        showAuthStep();
        document.getElementById("authError").textContent = "Sessão expirada. Digite a senha novamente.";
        return;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Não foi possível publicar a peça.");
      }

      // Atualiza imediatamente na tela atual enquanto a Cloudflare conclui o deploy (~30s)
      ITEMS.push({
        ref: data.item.ref,
        name: data.item.name,
        mat: data.item.mat,
        cat: data.item.cat,
        model: modelData,
        studio: studioData
      });
      renderTabs();
      renderGrid();

      document.getElementById("upName").value = "";
      document.getElementById("upRef").value = getNextRefSuggestion();
      resetUploadPreviews();
      okEl.textContent =
        "Peça " +
        data.item.ref +
        " enviada para o GitHub! Em ~30 segundos estará visível para todas as clientes.";
      showToast(data.item.ref + " publicada!");
    } catch (err) {
      errEl.textContent = err.message || "Erro ao publicar.";
    } finally {
      btn.disabled = false;
      btn.textContent = "Publicar peça no catálogo";
    }
  });
}

async function init() {
  setupEventListeners();
  try {
    if (window.location.protocol.startsWith("http")) {
      const res = await fetch("data/catalogo.json?v=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      ITEMS = await res.json();
    } else if (Array.isArray(window.CATALOGO_INICIAL)) {
      ITEMS = window.CATALOGO_INICIAL.slice();
    } else {
      throw new Error("Sem dados locais");
    }
  } catch (err) {
    if (Array.isArray(window.CATALOGO_INICIAL)) {
      ITEMS = window.CATALOGO_INICIAL.slice();
    } else {
      document.getElementById("grid").innerHTML =
        '<div class="empty-state">Não foi possível carregar o catálogo. Abra através de um servidor web ou da URL publicada.</div>';
      return;
    }
  }
  renderTabs();
  renderGrid();
}

init();
