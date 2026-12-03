import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

import {
  getFirestore, collection, addDoc, getDocs, query,
  where, orderBy, doc, getDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

import {
  getStorage, ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js";

import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const $ = id => document.getElementById(id);

let currentUser = null;
let isAdmin = false;
let isSignup = false;
let selectedFile = null;
let selectedAudio = null;
let previewUrl = null;

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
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
    return `<video src="${url}" controls playsinline></video>`;
  }

  return `<img class="sticker-media"
    src="${url}"
    alt="${safeText(item.title)}"
    loading="lazy">`;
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
        · بواسطة ${safeText(item.ownerName || "عضو")}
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
      '<div class="empty-state">أضف إعدادات Firebase أولاً.</div>';
    return;
  }

  try {
    const q = query(
      collection(db, "stickers"),
      where("status", "==", "approved"),
      orderBy("createdAt", "desc")
    );

    const snap = await getDocs(q);

    const items = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    $("stickerCount").textContent = items.length;

    $("galleryGrid").innerHTML = items.length
      ? items.map(card).join("")
      : '<div class="empty-state">لا توجد ملصقات منشورة بعد.</div>';

    filterGallery();

  } catch (error) {
    console.error(error);

    $("galleryGrid").innerHTML =
      '<div class="empty-state">تعذر تحميل المعرض. راجع Firebase.</div>';
  }
}

function filterGallery() {
  const term = $("searchInput").value.trim().toLowerCase();
  const category = $("categoryFilter").value;

  document.querySelectorAll(".sticker-card").forEach(el => {
    const matchesText = el.innerText.toLowerCase().includes(term);
    const matchesCategory =
      !category || el.innerText.includes(category);

    el.style.display =
      matchesText && matchesCategory ? "" : "none";
  });
}

$("searchInput").addEventListener("input", filterGallery);
$("categoryFilter").addEventListener("change", filterGallery);

$("galleryGrid").addEventListener("click", async event => {
  const button = event.target.closest("[data-share]");
  if (!button) return;

  try {
    await navigator.clipboard.writeText(location.href.split("#")[0]);
    toast("تم نسخ رابط الموقع");
  } catch {
    toast("انسخ رابط الموقع من شريط العنوان");
  }
});

// تسجيل الدخول

function showAuth() {
  $("authModal").classList.remove("hidden");
  $("authMessage").textContent = "";
}

$("loginBtn").onclick = showAuth;

$("closeAuth").onclick = () => {
  $("authModal").classList.add("hidden");
};

$("toggleAuth").onclick = () => {
  isSignup = !isSignup;

  $("authTitle").textContent =
    isSignup ? "إنشاء حساب" : "تسجيل الدخول";

  $("authSubmit").textContent =
    isSignup ? "إنشاء الحساب" : "دخول";

  $("toggleAuth").textContent =
    isSignup
      ? "لديك حساب؟ تسجيل الدخول"
      : "إنشاء حساب جديد";
};

$("authSubmit").onclick = async () => {
  if (!validConfig()) {
    $("authMessage").textContent =
      "أكمل إعداد Firebase أولاً.";
    return;
  }

  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  if (!email || password.length < 6) {
    $("authMessage").textContent =
      "أدخل البريد وكلمة مرور 6 أحرف على الأقل.";
    return;
  }

  try {
    if (isSignup) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }

    $("authModal").classList.add("hidden");
    toast("تم تسجيل الدخول");

  } catch (error) {
    $("authMessage").textContent = authError(error.code);
  }
};

function authError(code) {
  const errors = {
    "auth/email-already-in-use": "البريد مستخدم بالفعل",
    "auth/invalid-email": "البريد غير صحيح",
    "auth/weak-password": "كلمة المرور ضعيفة",
    "auth/invalid-credential": "بيانات الدخول غير صحيحة",
    "auth/network-request-failed": "تحقق من اتصال الإنترنت"
  };

  return errors[code] || "حدث خطأ، راجع البيانات وحاول مرة أخرى.";
}

$("logoutBtn").onclick = () => signOut(auth);

// التحقق من المستخدم والأدمن

onAuthStateChanged(auth, async user => {
  currentUser = user;
  isAdmin = false;

  if (user) {
    $("userLabel").textContent = user.email;
    $("loginBtn").classList.add("hidden");
    $("logoutBtn").classList.remove("hidden");

    try {
      const profile = await getDoc(doc(db, "users", user.uid));

      isAdmin =
        profile.exists() &&
        profile.data().role === "admin";

    } catch (error) {
      console.error(error);
    }

  } else {
    $("userLabel").textContent = "زائر";
    $("loginBtn").classList.remove("hidden");
    $("logoutBtn").classList.add("hidden");
  }

  $("adminPanel").classList.toggle("hidden", !isAdmin);

  if (isAdmin) {
    loadPending();
  }
});

// اختيار صورة أو فيديو

$("mediaFile").addEventListener("change", event => {
  selectedFile = event.target.files[0] || null;

  if (!selectedFile) return;

  if (previewUrl) URL.revokeObjectURL(previewUrl);

  previewUrl = URL.createObjectURL(selectedFile);

  const wrap = $("previewWrap");

  if (selectedFile.type.startsWith("video/")) {
    wrap.innerHTML = `
      <video src="${previewUrl}" controls playsinline></video>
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
});

// الكتابة والإيموجي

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
  button.textContent = "جارٍ إزالة الخلفية...";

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
      <img id="previewImage"
        src="${previewUrl}" alt="بدون خلفية">
    `;

    updateOverlays();
    toast("تمت إزالة الخلفية");

  } catch (error) {
    console.error(error);
    toast("تعذرت إزالة الخلفية. جرّب صورة أخرى.");

  } finally {
    button.disabled = false;
    button.textContent = "إزالة الخلفية";
  }
};

// تنزيل صورة PNG

$("exportBtn").onclick = async () => {
  if (!selectedFile || !selectedFile.type.startsWith("image/")) {
    return toast("تنزيل PNG متاح للصور فقط");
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
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);

      link.href = url;
      link.download = "abdo-sticker.png";
      link.click();

      URL.revokeObjectURL(url);
    }, "image/png");

  } catch (error) {
    toast("تعذر تجهيز الصورة");
  }
};

// رفع الملفات إلى Firebase

async function uploadFile(file, path) {
  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, file, {
    contentType: file.type
  });

  return await getDownloadURL(storageRef);
}

// نشر الملصق للمراجعة

$("publishBtn").onclick = async () => {
  if (!currentUser) return showAuth();

  if (!selectedFile) {
    return toast("اختر صورة أو فيديو أولاً");
  }

  if (!validConfig()) {
    return toast("أكمل إعداد Firebase أولاً");
  }

  const title =
    $("titleInput").value.trim() || "ملصق جديد";

  const button = $("publishBtn");

  button.disabled = true;
  button.textContent = "جارٍ الرفع...";

  try {
    const id = crypto.randomUUID();

    const safeName = selectedFile.name.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    const mediaUrl = await uploadFile(
      selectedFile,
      `uploads/${currentUser.uid}/${id}-${safeName}`
    );

    let audioUrl = "";

    if (selectedAudio) {
      const audioName = selectedAudio.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      audioUrl = await uploadFile(
        selectedAudio,
        `audio/${currentUser.uid}/${id}-${audioName}`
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
      ownerId: currentUser.uid,
      ownerName: currentUser.email.split("@")[0],
      status: "pending",
      createdAt: serverTimestamp()
    });

    toast("تم إرسال التصميم للمراجعة");

    $("titleInput").value = "";
    $("captionInput").value = "";
    $("mediaFile").value = "";
    $("audioFile").value = "";

    selectedFile = null;
    selectedAudio = null;

    $("previewWrap").innerHTML =
      '<div class="preview-placeholder">ستظهر معاينة التصميم هنا</div>';

  } catch (error) {
    console.error(error);
    toast("فشل الرفع. راجع إعدادات Firebase.");

  } finally {
    button.disabled = false;
    button.textContent = "إرسال للمراجعة";
  }
};

// لوحة تحكم الأدمن

async function loadPending() {
  if (!isAdmin) return;

  try {
    const snap = await getDocs(
      query(
        collection(db, "stickers"),
        where("status", "==", "pending")
      )
    );

    const items = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    $("pendingCount").textContent = items.length;
    $("approvedCount").textContent = "—";

    $("pendingList").innerHTML = items.length
      ? items.map(item => `
        <div class="pending-item">
          ${item.mediaType?.startsWith("video/")
            ? `<video src="${safeText(item.mediaUrl)}"></video>`
            : `<img src="${safeText(item.mediaUrl)}">`
          }

          <div>
            <b>${safeText(item.title)}</b>
            <p>${safeText(item.category)} · ${safeText(item.ownerName)}</p>
            ${item.audioUrl ? "<small>يتضمن صوتاً مرفقاً</small>" : ""}
          </div>

          <button class="btn btn-green"
            data-approve="${item.id}">
            نشر
          </button>

          <button class="btn btn-outline"
            data-reject="${item.id}">
            رفض
          </button>
        </div>
      `).join("")
      : '<div class="empty-state">لا توجد طلبات معلقة.</div>';

  } catch (error) {
    console.error(error);

    $("pendingList").innerHTML =
      '<div class="empty-state">تعذر تحميل الطلبات.</div>';
  }
}

$("pendingList").addEventListener("click", async event => {
  const approve = event.target.closest("[data-approve]");
  const reject = event.target.closest("[data-reject]");

  if (!approve && !reject) return;

  const button = approve || reject;
  const id = button.dataset[approve ? "approve" : "reject"];

  try {
    await updateDoc(doc(db, "stickers", id), {
      status: approve ? "approved" : "rejected",
      reviewedAt: serverTimestamp(),
      reviewedBy: currentUser.uid
    });

    toast(approve ? "تم نشر الملصق" : "تم رفض الملصق");

    loadPending();
    loadGallery();

  } catch (error) {
    console.error(error);
    toast("تعذر تنفيذ الإجراء");
  }
});

// الحزم

$("packBtn").onclick = () => {
  if (!currentUser) return showAuth();

  toast("ميزة الحزم قيد الإعداد حالياً.");
};

loadGallery();
