
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";

import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js";

import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);

const $ = id => document.getElementById(id);

let selectedFile = null;
let selectedAudio = null;
let previewUrl = null;
let galleryItems = [];

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");

  setTimeout(() => {
    el.classList.remove("show");
  }, 3000);
}

function validConfig() {
  return firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.includes("ضع_") &&
    firebaseConfig.projectId !== "YOUR_PROJECT_ID";
}

function safeText(value) {
  return String(value || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function mediaMarkup(item) {
  const url = safeText(item.mediaUrl || "");

  if (item.mediaType?.startsWith("video/")) {
    return `
      <video class="sticker-media"
        src="${url}"
        controls
        playsinline
        preload="metadata"></video>
    `;
  }

  return `
    <img class="sticker-media"
      src="${url}"
      alt="${safeText(item.title)}"
      loading="lazy">
  `;
}

function card(item) {
  return `
    <article class="sticker-card">
      <div class="media-box">
        ${mediaMarkup(item)}
      </div>

      <h3>${safeText(item.title)}</h3>

      <p class="sticker-meta">
        ${safeText(item.category)}
        · بواسطة ${safeText(item.ownerName || "زائر")}
      </p>

      ${item.audioUrl ? `
        <audio controls preload="none"
          src="${safeText(item.audioUrl)}"></audio>
      ` : ""}

      <div class="card-actions">
        <button class="btn btn-outline"
          data-share="${safeText(item.id)}">
          مشاركة
        </button>

        <a class="btn btn-green"
          href="${safeText(item.mediaUrl)}"
          download>
          تنزيل
        </a>
      </div>
    </article>
  `;
}

async function loadGallery() {
  if (!validConfig()) {
    $("galleryGrid").innerHTML =
      '<div class="empty-state">إعدادات Firebase غير مكتملة.</div>';
    return;
  }

  $("galleryGrid").innerHTML =
    '<div class="empty-state">جارٍ تحميل الملصقات...</div>';

  try {
    const q = query(
      collection(db, "stickers"),
      where("status", "==", "approved"),
      orderBy("createdAt", "desc")
    );

    const snap = await getDocs(q);

    galleryItems = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    $("stickerCount").textContent = galleryItems.length;

    filterGallery();

  } catch (error) {
    console.error(error);

    $("galleryGrid").innerHTML =
      '<div class="empty-state">تعذر تحميل المعرض. راجع إعدادات Firebase.</div>';
  }
}

function filterGallery() {
  const term = $("searchInput").value.trim().toLowerCase();
  const category = $("categoryFilter").value;

  const items = galleryItems.filter(item => {
    const matchesText =
      `${item.title || ""} ${item.category || ""}`
        .toLowerCase()
        .includes(term);

    const matchesCategory =
      !category || item.category === category;

    return matchesText && matchesCategory;
  });

  $("galleryGrid").innerHTML = items.length
    ? items.map(card).join("")
    : '<div class="empty-state">لا توجد ملصقات مطابقة.</div>';
}

$("searchInput").addEventListener("input", filterGallery);
$("categoryFilter").addEventListener("change", filterGallery);

$("galleryGrid").addEventListener("click", async event => {
  const button = event.target.closest("[data-share]");
  if (!button) return;

  const item = galleryItems.find(
    item => item.id === button.dataset.share
  );

  if (!item) return;

  try {
    const shareData = {
      title: item.title || "ABDO STICKERS",
      text: "شاهد هذا الملصق من ABDO STICKERS",
      url: location.origin + location.pathname + "#gallery"
    };

    if (navigator.share) {
      await navigator.share(shareData);
    } else {
      await navigator.clipboard.writeText(shareData.url);
      toast("تم نسخ رابط الموقع");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      toast("تعذرت المشاركة");
    }
  }
});

// اختيار صورة أو فيديو

$("mediaFile").addEventListener("change", event => {
  selectedFile = event.target.files[0] || null;

  if (!selectedFile) return;

  const allowedTypes = [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm"
  ];

  if (!allowedTypes.includes(selectedFile.type)) {
    selectedFile = null;
    event.target.value = "";
    return toast("نوع الملف غير مدعوم");
  }

  if (selectedFile.size > 20 * 1024 * 1024) {
    selectedFile = null;
    event.target.value = "";
    return toast("الحد الأقصى للملف 20 ميجابايت");
  }

  if (previewUrl) URL.revokeObjectURL(previewUrl);

  previewUrl = URL.createObjectURL(selectedFile);

  const wrap = $("previewWrap");

  if (selectedFile.type.startsWith("video/")) {
    wrap.innerHTML = `
      <video src="${previewUrl}"
        controls playsinline></video>
    `;
  } else {
    wrap.innerHTML = `
      <img id="previewImage"
        src="${previewUrl}" alt="preview">
    `;
  }

  updateOverlays();
});

$("audioFile").addEventListener("change", event => {
  selectedAudio = event.target.files[0] || null;

  if (selectedAudio && selectedAudio.size > 10 * 1024 * 1024) {
    selectedAudio = null;
    event.target.value = "";
    toast("حجم الصوت أكبر من 10 ميجابايت");
  }
});

// النص والإيموجي

function updateOverlays() {
  const wrap = $("previewWrap");

  wrap.querySelector(".preview-caption")?.remove();
  wrap.querySelector(".preview-emoji")?.remove();

  if ($("captionInput").value) {
    const text = document.createElement("div");
    text.className = "preview-caption";
    text.textContent = $("captionInput").value;
    wrap.append(text);
  }

  if ($("emojiInput").value) {
    const emoji = document.createElement("div");
    emoji.className = "preview-emoji";
    emoji.textContent = $("emojiInput").value;
    wrap.append(emoji);
  }
}

$("captionInput").addEventListener("input", updateOverlays);
$("emojiInput").addEventListener("change", updateOverlays);

// إزالة الخلفية

$("removeBgBtn").onclick = async () => {
  if (!selectedFile || !selectedFile.type.startsWith("image/")) {
    return toast("اختر صورة أولاً");
  }

  const button = $("removeBgBtn");
  button.disabled = true;
  button.textContent = "جارٍ المعالجة...";

  try {
    const mod = await import(
      "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm"
    );

    const blob = await mod.removeBackground(selectedFile);

    selectedFile = new File(
      [blob],
      "abdo-no-bg.png",
      { type: "image/png" }
    );

    if (previewUrl) URL.revokeObjectURL(previewUrl);

    previewUrl = URL.createObjectURL(selectedFile);

    $("previewWrap").innerHTML = `
      <img src="${previewUrl}" alt="بدون خلفية">
    `;

    updateOverlays();
    toast("تمت إزالة الخلفية");

  } catch (error) {
    console.error(error);
    toast("تعذرت إزالة الخلفية");
  } finally {
    button.disabled = false;
    button.textContent = "إزالة الخلفية";
  }
};

// تنزيل صورة PNG

$("exportBtn").onclick = async () => {
  if (!selectedFile || !selectedFile.type.startsWith("image/")) {
    return toast("اختر صورة أولاً");
  }

  try {
    const img = new Image();
    img.src = previewUrl;
    await img.decode();

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;

    ctx.drawImage(img, 0, 0);

    const text = $("captionInput").value;
    const emoji = $("emojiInput").value;

    ctx.textAlign = "center";
    ctx.font = `bold ${Math.max(30, canvas.width / 12)}px sans-serif`;
    ctx.lineWidth = Math.max(4, canvas.width / 150);
    ctx.strokeStyle = "#111";
    ctx.fillStyle = "#fff";

    if (text) {
      const y = canvas.height - Math.max(25, canvas.height * .08);
      ctx.strokeText(text, canvas.width / 2, y);
      ctx.fillText(text, canvas.width / 2, y);
    }

    if (emoji) {
      ctx.font = `${Math.max(45, canvas.width / 8)}px sans-serif`;
      ctx.fillText(emoji, canvas.width * .85, canvas.height * .18);
    }

    canvas.toBlob(blob => {
      if (!blob) return toast("تعذر تجهيز الصورة");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "abdo-sticker.png";
      link.click();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");

  } catch (error) {
    console.error(error);
    toast("تعذر تجهيز الصورة");
  }
};

// رفع الملفات

async function uploadFile(file, path) {
  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, file, {
    contentType: file.type
  });

  return getDownloadURL(storageRef);
}

// إرسال التصميم للمراجعة

$("publishBtn").onclick = async () => {
  if (!validConfig()) {
    return toast("إعدادات Firebase غير مكتملة");
  }

  if (!selectedFile) {
    return toast("اختر صورة أو فيديو أولاً");
  }

  const title =
    $("titleInput").value.trim() || "ملصق جديد";

  const button = $("publishBtn");
  button.disabled = true;
  button.textContent = "جارٍ الإرسال...";

  try {
    const id = crypto.randomUUID();

    const safeName = selectedFile.name.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    const mediaUrl = await uploadFile(
      selectedFile,
      `uploads/anonymous/${id}-${safeName}`
    );

    let audioUrl = "";

    if (selectedAudio) {
      const audioName = selectedAudio.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      audioUrl = await uploadFile(
        selectedAudio,
        `audio/anonymous/${id}-${audioName}`
      );
    }

    await addDoc(collection(db, "stickers"), {
      title,
      category: $("newCategory").value,
      mediaUrl,
      mediaType: selectedFile.type,
      audioUrl,
      caption: $("captionInput").value,
      emoji: $("emojiInput").value,
      ownerId: "anonymous",
      ownerName: "زائر",
      status: "pending",
      createdAt: serverTimestamp()
    });

    toast("تم إرسال التصميم للمراجعة بنجاح");

    $("titleInput").value = "";
    $("captionInput").value = "";
    $("mediaFile").value = "";
    $("audioFile").value = "";

    selectedFile = null;
    selectedAudio = null;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;

    $("previewWrap").innerHTML =
      '<div class="preview-placeholder">ستظهر معاينة التصميم هنا</div>';

  } catch (error) {
    console.error(error);
    toast("فشل الإرسال. راجع إعدادات Firebase وقواعد الحماية.");
  } finally {
    button.disabled = false;
    button.textContent = "إرسال للمراجعة";
  }
};

// الحزم

$("packBtn").onclick = () => {
  toast("ميزة الحزم قيد التطوير");
};

// بدء الموقع

loadGallery();
