import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { Peer } from "peerjs";

// --- Elemen DOM Tampilan ---
const landingView = document.getElementById("landing-view");
const roomView = document.getElementById("room-view");

const btnStartMain = document.getElementById("btn-start-main");
const btnQuickStart = document.getElementById("btn-quick-start");
const btnLeaveRoom = document.getElementById("btn-leave-room");
const btnHangup = document.getElementById("btn-hangup");

const btnGuideLanding = document.getElementById("btn-guide-landing");
const btnViewGuideHero = document.getElementById("btn-view-guide-hero");
const btnGuideRoom = document.getElementById("btn-guide-room");
const guideModal = document.getElementById("guide-modal");
const btnCloseModal = document.getElementById("btn-close-modal");

const btnCopyId = document.getElementById("btn-copy-id");
const toastMessage = document.getElementById("toast-message");

const btnToggleCam = document.getElementById("btn-toggle-cam");
const btnToggleMic = document.getElementById("btn-toggle-mic");

const localVideo = document.getElementById("localWebcam");
const remoteVideo = document.getElementById("remoteVideo");
const remotePlaceholder = document.getElementById("remote-placeholder");
const statusTxt = document.getElementById("status");
const statusDot = document.getElementById("status-dot");
const myIdDisplay = document.getElementById("my-id");
const peerIdInput = document.getElementById("peer-id-input");
const connectBtn = document.getElementById("connect-btn");
const localSubTxt = document.getElementById("local-sub");
const remoteSubTxt = document.getElementById("remote-sub");

// --- Variabel State Aplikasi ---
let handLandmarker = undefined;
let lastVideoTime = -1;
let localStream = null;
let currentText = "";
let animFrameId = null;
let isSystemStarted = false;
let isCamActive = true;
let isMicActive = true;

// Variabel Jaringan WebRTC (PeerJS)
let peer = null;
let currentCall = null;
let dataConnection = null;

// =========================================================================
// HELPER STATUS & TOAST
// =========================================================================
function setAppStatus(text, state = "normal") {
  if (statusTxt) statusTxt.innerText = text;
  if (!statusDot) return;

  statusDot.className = "status-dot";
  if (state === "loading") {
    statusDot.classList.add("loading");
  } else if (state === "active") {
    statusDot.classList.add("active");
  } else if (state === "error") {
    statusDot.classList.add("error");
  }
}

function showToast(msg) {
  if (!toastMessage) return;
  toastMessage.innerText = msg;
  toastMessage.classList.add("show");
  setTimeout(() => {
    toastMessage.classList.remove("show");
  }, 2500);
}

// =========================================================================
// NAVIGASI VIEW & MODAL
// =========================================================================
function showRoom() {
  landingView.classList.add("view-hidden");
  roomView.classList.remove("view-hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (!isSystemStarted) {
    startSystem();
  }
}

function showLanding() {
  stopSystem();
  roomView.classList.add("view-hidden");
  landingView.classList.remove("view-hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openGuideModal() {
  if (guideModal) guideModal.classList.add("open");
}

function closeGuideModal() {
  if (guideModal) guideModal.classList.remove("open");
}

// Event Listeners Navigasi
btnStartMain?.addEventListener("click", showRoom);
btnQuickStart?.addEventListener("click", showRoom);
btnLeaveRoom?.addEventListener("click", showLanding);
btnHangup?.addEventListener("click", showLanding);

btnGuideLanding?.addEventListener("click", openGuideModal);
btnViewGuideHero?.addEventListener("click", openGuideModal);
btnGuideRoom?.addEventListener("click", openGuideModal);
btnCloseModal?.addEventListener("click", closeGuideModal);

guideModal?.addEventListener("click", (e) => {
  if (e.target === guideModal) closeGuideModal();
});

// Copy ID Listener
btnCopyId?.addEventListener("click", () => {
  const id = myIdDisplay?.innerText?.trim();
  if (!id || id === "Mendapatkan ID..." || id.includes("Error")) {
    showToast("ID belum siap untuk disalin!");
    return;
  }
  navigator.clipboard.writeText(id).then(() => {
    showToast("ID berhasil disalin ke clipboard! 📋");
  }).catch(() => {
    showToast("Gagal menyalin ID.");
  });
});

// Toggle Kamera & Mikrofon
btnToggleCam?.addEventListener("click", () => {
  if (!localStream) return;
  isCamActive = !isCamActive;
  localStream.getVideoTracks().forEach(track => track.enabled = isCamActive);
  btnToggleCam.innerHTML = isCamActive ? "<span>📹 Kamera Aktif</span>" : "<span style='color:#ea4335;'>📷 Kamera Mati</span>";
});

btnToggleMic?.addEventListener("click", () => {
  if (!localStream) return;
  isMicActive = !isMicActive;
  localStream.getAudioTracks().forEach(track => track.enabled = isMicActive);
  btnToggleMic.innerHTML = isMicActive ? "<span>🎙️ Mic Aktif</span>" : "<span style='color:#ea4335;'>🔇 Mic Mati</span>";
});

// =========================================================================
// INISIALISASI SISTEM (Dijalankan hanya saat masuk room)
// =========================================================================
async function startSystem() {
  isSystemStarted = true;
  setAppStatus("Memuat Model AI MediaPipe...", "loading");

  try {
    if (!handLandmarker) {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm"
      );
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 1
      });
    }

    setAppStatus("Model AI Siap! Mengakses kamera...", "loading");
    startCameraAndNetwork();
  } catch (err) {
    console.error("Gagal menginisialisasi MediaPipe:", err);
    setAppStatus("Gagal memuat AI", "error");
  }
}

function stopSystem() {
  isSystemStarted = false;

  // Hentikan loop animasi deteksi
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }

  // Matikan track webcam & audio
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  if (localVideo) localVideo.srcObject = null;
  if (remoteVideo) remoteVideo.srcObject = null;
  if (remotePlaceholder) remotePlaceholder.classList.remove("hidden");

  // Putus panggilan & koneksi jika ada
  if (currentCall) {
    currentCall.close();
    currentCall = null;
  }
  if (dataConnection) {
    dataConnection.close();
    dataConnection = null;
  }
  if (peer) {
    peer.destroy();
    peer = null;
  }

  if (myIdDisplay) myIdDisplay.innerText = "Mendapatkan ID...";
  if (localSubTxt) localSubTxt.innerText = "-";
  if (remoteSubTxt) remoteSubTxt.innerText = "Menunggu isyarat...";
}

// 2. Nyalakan Kamera lokal & Siapkan Koneksi PeerJS
function startCameraAndNetwork() {
  navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: true })
    .then((stream) => {
      localStream = stream;
      localVideo.srcObject = stream;
      localVideo.addEventListener("loadeddata", onVideoReady);
      initWebRTC();
    })
    .catch((err) => {
      console.error("Akses kamera gagal:", err);
      setAppStatus("Akses kamera ditolak / error", "error");
    });
}

function onVideoReady() {
  predictWebcam();
}

// 3. Setup Inti WebRTC (PeerJS)
function initWebRTC() {
  setAppStatus("Menghubungkan ke signaling...", "loading");

  peer = new Peer(undefined, {
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    path: '/'
  });

  peer.on('open', (id) => {
    console.log("ID PeerJS Berhasil didapat:", id);
    if (myIdDisplay) {
      myIdDisplay.innerText = id;
    }
    setAppStatus("Siap Memanggil / Menerima", "active");
  });

  peer.on('call', (call) => {
    currentCall = call;
    setAppStatus("Menerima panggilan...", "loading");
    call.answer(localStream);
    call.on('stream', (remoteStream) => {
      remoteVideo.srcObject = remoteStream;
      if (remotePlaceholder) remotePlaceholder.classList.add("hidden");
      setAppStatus("Panggilan Terhubung!", "active");
    });
    call.on('close', () => {
      if (remoteVideo) remoteVideo.srcObject = null;
      if (remotePlaceholder) remotePlaceholder.classList.remove("hidden");
      setAppStatus("Panggilan Berakhir", "normal");
    });
  });

  peer.on('connection', (conn) => {
    dataConnection = conn;
    setupDataChannelEvents();
  });

  peer.on('error', (err) => {
    console.error("PeerJS Error:", err);
    setAppStatus(`Error Jaringan: ${err.type}`, "error");
  });
}

connectBtn?.addEventListener('click', () => {
  if (!peer) return alert("Server jaringan belum siap!");
  
  const remotePeerId = peerIdInput.value.trim();
  if (!remotePeerId) return alert("Masukkan ID temanmu terlebih dahulu!");

  setAppStatus("Menghubungi teman...", "loading");

  currentCall = peer.call(remotePeerId, localStream);
  if (currentCall) {
    currentCall.on('stream', (remoteStream) => {
      remoteVideo.srcObject = remoteStream;
      if (remotePlaceholder) remotePlaceholder.classList.add("hidden");
      setAppStatus("Panggilan Terhubung!", "active");
    });
    currentCall.on('close', () => {
      if (remoteVideo) remoteVideo.srcObject = null;
      if (remotePlaceholder) remotePlaceholder.classList.remove("hidden");
      setAppStatus("Panggilan Berakhir", "normal");
    });
  }

  dataConnection = peer.connect(remotePeerId);
  setupDataChannelEvents();
});

function setupDataChannelEvents() {
  if (!dataConnection) return;

  dataConnection.on('open', () => {
    console.log("Jalur data WebRTC berhasil terbuka!");
    setAppStatus("Terhubung & Subtitle Siap!", "active");
  });
  
  dataConnection.on('data', (data) => {
    if (remoteSubTxt) {
      remoteSubTxt.innerText = data;
    }
  });

  dataConnection.on('close', () => {
    if (remoteSubTxt) remoteSubTxt.innerText = "Koneksi data terputus";
  });
}

// =========================================================================
// 4. PROSES MEDIAPIPE SIBI (A-P) + KATA/FRASA POPULER
// =========================================================================
async function predictWebcam() {
  if (!isSystemStarted || !localVideo || !handLandmarker) return;

  let startTimeMs = performance.now();
  
  if (lastVideoTime !== localVideo.currentTime && localVideo.readyState >= 2) {
    lastVideoTime = localVideo.currentTime;
    const results = handLandmarker.detectForVideo(localVideo, startTimeMs);
    
    let detectedSign = "(Mendeteksi gerakan...)";

    if (results.landmarks && results.landmarks.length > 0) {
      const landmarks = results.landmarks[0];
      
      // --- FONDASI LOGIKA JARI (Status Jari TEGAK lurus ke atas) ---
      const isThumbUp   = landmarks[4].y < landmarks[3].y;
      const isIndexUp   = landmarks[8].y < landmarks[6].y;
      const isMiddleUp  = landmarks[12].y < landmarks[10].y;
      const isRingUp    = landmarks[16].y < landmarks[14].y;
      const isPinkyUp   = landmarks[20].y < landmarks[18].y;

      // Status Jari TEKUK (Mengepal ke bawah melewati sendi pangkal)
      const isIndexDown  = landmarks[8].y > landmarks[5].y;
      const isMiddleDown = landmarks[12].y > landmarks[9].y;
      const isRingDown   = landmarks[16].y > landmarks[13].y;
      const isPinkyDown  = landmarks[20].y > landmarks[17].y;

      // Fitur Deteksi Arah Horizontal (Menunjuk ke Samping)
      const isIndexHorizontal = Math.abs(landmarks[8].x - landmarks[5].x) > 0.1;
      const isMiddleHorizontal = Math.abs(landmarks[12].x - landmarks[9].x) > 0.1;

      // Hitung Jarak Euclidean Antar Ujung Jari
      const distThumbToIdx  = Math.hypot(landmarks[4].x - landmarks[8].x, landmarks[4].y - landmarks[8].y);
      const distThumbToMid  = Math.hypot(landmarks[4].x - landmarks[12].x, landmarks[4].y - landmarks[12].y);
      const distIdxToMid    = Math.hypot(landmarks[8].x - landmarks[12].x, landmarks[8].y - landmarks[12].y);
      const distThumbToPinky = Math.hypot(landmarks[4].x - landmarks[20].x, landmarks[4].y - landmarks[20].y);

      // =====================================================================
      // Kata / Frasa Populer
      // =====================================================================
      if (isThumbUp && isIndexUp && isPinkyUp && isMiddleDown && isRingDown && distThumbToIdx > 0.08) {
        detectedSign = "I LOVE YOU 🤟";
      }
      else if (isThumbUp && isIndexUp && isMiddleUp && isRingUp && isPinkyUp && distIdxToMid > 0.05) {
        detectedSign = "HALO 👋";
      }

      // =====================================================================
      // AREA ABJAD SIBI (A - P)
      // =====================================================================
      // Huruf B: Empat jari tegak lurus rapat ke atas, jempol melipat di depan telapak
      else if (isIndexUp && isMiddleUp && isRingUp && isPinkyUp && landmarks[4].y > landmarks[10].y) {
        detectedSign = "Huruf: B";
      }
      // Huruf D: Hanya telunjuk tegak ke atas, jempol melengkung menyentuh jari tengah
      else if (isIndexUp && !isMiddleUp && !isRingUp && !isPinkyUp && distThumbToMid < 0.05) {
        detectedSign = "Huruf: D";
      }
      // Huruf F: Ujung jempol & telunjuk menempel rapat, 3 jari sisa tegak lurus ke atas
      else if (distThumbToIdx < 0.04 && isMiddleUp && isRingUp && isPinkyUp && distThumbToMid > 0.05) {
        detectedSign = "Huruf: F";
      }
      // Huruf I: Hanya jari kelingking tunggal yang berdiri lurus tegak ke atas
      else if (!isIndexUp && !isMiddleUp && !isRingUp && isPinkyUp && Math.abs(landmarks[20].x - landmarks[17].x) < 0.04) {
        detectedSign = "Huruf: I";
      }
      // Huruf J: Kelingking tegak ke atas, namun posisi sumbu X melengkung/miring
      else if (!isIndexUp && !isMiddleUp && !isRingUp && isPinkyUp && Math.abs(landmarks[20].x - landmarks[17].x) >= 0.04) {
        detectedSign = "Huruf: J";
      }
      // Huruf L: Jempol dan Telunjuk TEGAK lurus (V-shape lebar), sisa 3 jari mengepal bawah
      else if (isThumbUp && isIndexUp && isMiddleDown && isRingDown && isPinkyDown && distThumbToIdx > 0.10) {
        detectedSign = "Huruf: L";
      }
      // Huruf K: Telunjuk & Tengah TEGAK (seperti V), Jempol masuk di antara keduanya
      else if (isIndexUp && isMiddleUp && !isRingUp && !isPinkyUp && landmarks[4].y < landmarks[9].y && landmarks[4].y > landmarks[12].y) {
        detectedSign = "Huruf: K";
      }
      // Huruf P: Bentuk jari mirip K (Telunjuk & Tengah terbuka), tapi arahnya horizontal/tunduk ke bawah
      else if (isIndexHorizontal && isMiddleHorizontal && landmarks[8].y > landmarks[5].y && landmarks[12].y > landmarks[9].y) {
        detectedSign = "Huruf: P";
      }
      // Huruf H: Jari telunjuk dan tengah lurus horizontal menunjuk ke samping bersamaan
      else if (isIndexHorizontal && isMiddleHorizontal && !isRingUp && !isPinkyUp) {
        detectedSign = "Huruf: H";
      }
      // Huruf G: Hanya jari telunjuk lurus horizontal menunjuk ke samping, jari tengah mengepal
      else if (isIndexHorizontal && isMiddleDown && !isRingUp && !isPinkyUp) {
        detectedSign = "Huruf: G";
      }
      // Huruf O: Semua jari menekuk melengkung, ujung jempol mendekati atau menempel ke semua ujung jari
      else if (distThumbToIdx < 0.06 && distThumbToMid < 0.06 && distThumbToPinky < 0.07) {
        detectedSign = "Huruf: O";
      }
      // Huruf M: Jari mengepal ke bawah, jempol berada di bawah tingkat jari manis
      else if (isIndexDown && isMiddleDown && isRingDown && isPinkyDown && landmarks[4].x > landmarks[14].x) {
        detectedSign = "Huruf: M";
      }
      // Huruf N: Jari mengepal ke bawah, jempol naik diselipkan di antara telunjuk dan tengah
      else if (isIndexDown && isMiddleDown && isRingDown && isPinkyDown && landmarks[4].x > landmarks[10].x && landmarks[4].x <= landmarks[14].x) {
        detectedSign = "Huruf: N";
      }
      // Huruf C: Jari tangan melengkung setengah lingkaran membentuk huruf C
      else if (landmarks[4].x > landmarks[8].x && distThumbToIdx > 0.06 && distThumbToIdx < 0.14) {
        detectedSign = "Huruf: C";
      }
      // Huruf A: Tangan mengepal rapat, posisi jempol tegak berdiri menempel ketat di samping luar telunjuk
      else if (isIndexDown && isMiddleDown && isRingDown && isPinkyDown && landmarks[4].y < landmarks[6].y && landmarks[4].x < landmarks[5].x) {
        detectedSign = "Huruf: A";
      }
      // Huruf E: Base seperti huruf B, tapi ujung 4 jari menekuk sedikit ke bawah
      else if (
        landmarks[8].y > landmarks[7].y && landmarks[8].y < landmarks[5].y &&
        landmarks[12].y > landmarks[11].y && landmarks[12].y < landmarks[9].y &&
        landmarks[16].y > landmarks[15].y && landmarks[16].y < landmarks[13].y &&
        landmarks[20].y > landmarks[19].y && landmarks[20].y < landmarks[17].y &&
        landmarks[4].x > landmarks[3].x
      ) {
        detectedSign = "Huruf: E";
      }
    
    } else {
      detectedSign = "Tidak ada tangan terdeteksi";
    }

    if (localSubTxt) {
      localSubTxt.innerText = detectedSign;
    }

    if (detectedSign !== currentText) {
      currentText = detectedSign;
      if (dataConnection && dataConnection.open) {
        dataConnection.send(currentText);
      }
    }
  }
  
  animFrameId = window.requestAnimationFrame(predictWebcam);
}
