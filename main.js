import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { Peer } from "peerjs";

// Elemen DOM Tampilan
const localVideo = document.getElementById("localWebcam");
const remoteVideo = document.getElementById("remoteVideo");
const statusTxt = document.getElementById("status");
const myIdDisplay = document.getElementById("my-id");
const peerIdInput = document.getElementById("peer-id-input");
const connectBtn = document.getElementById("connect-btn");
const localSubTxt = document.getElementById("local-sub");
const remoteSubTxt = document.getElementById("remote-sub");

let handLandmarker = undefined;
let lastVideoTime = -1;
let localStream = null;
let currentText = "";

// Variabel Jaringan WebRTC (PeerJS)
let peer = null;
let dataConnection = null; 

// 1. Inisialisasi MediaPipe
async function initMediaPipe() {
  statusTxt.innerText = "Memuat Model AI...";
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
  statusTxt.innerText = "Model AI Siap! Menyalakan Jaringan...";
  startCameraAndNetwork();
}

// 2. Nyalakan Kamera lokal & Siapkan Koneksi PeerJS
function startCameraAndNetwork() {
  navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: true })
    .then((stream) => {
      localStream = stream;
      localVideo.srcObject = stream;
      localVideo.addEventListener("loadeddata", predictWebcam);
      initWebRTC();
    })
    .catch((err) => {
      console.error("Akses kamera gagal:", err);
      statusTxt.innerText = "Kamera diblokir atau error.";
    });
}

// 3. Setup Inti WebRTC (PeerJS)
function initWebRTC() {
  statusTxt.innerText = "Menghubungkan ke server signaling...";

  // FIX: Kata 'const' dihapus agar benar-benar mengisi variabel global 'peer'
  peer = new Peer(undefined, {
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    path: '/'
  });

  peer.on('open', (id) => {
    console.log("ID PeerJS Berhasil didapat:", id);
    // Tembak langsung ke elemen UI milik Nona
    if (myIdDisplay) {
      myIdDisplay.innerText = id;
    }
    statusTxt.innerText = "Siap melakukan panggilan WebRTC!";
  });

  peer.on('call', (call) => {
    statusTxt.innerText = "Menerima panggilan masuk...";
    call.answer(localStream);
    call.on('stream', (remoteStream) => {
      remoteVideo.srcObject = remoteStream;
      statusTxt.innerText = "Panggilan terhubung!";
    });
  });

  peer.on('connection', (conn) => {
    dataConnection = conn;
    setupDataChannelEvents();
  });

  peer.on('error', (err) => {
    console.error("PeerJS Terjadi Error:", err);
    statusTxt.innerText = `Error Jaringan: ${err.type}`;
  });
}

connectBtn.addEventListener('click', () => {
  if (!peer) return alert("Sabar Nona, server jaringan belum siap!");
  
  const remotePeerId = peerIdInput.value.trim();
  if (!remotePeerId) return alert("Masukkan ID temanmu dulu, Nona!");

  statusTxt.innerText = "Menghubungkan...";

  const call = peer.call(remotePeerId, localStream);
  call.on('stream', (remoteStream) => {
    remoteVideo.srcObject = remoteStream;
    statusTxt.innerText = "Panggilan video terhubung!";
  });

  dataConnection = peer.connect(remotePeerId);
  setupDataChannelEvents();
});

function setupDataChannelEvents() {
  if (!dataConnection) return;

  dataConnection.on('open', () => {
    console.log("Jalur data WebRTC berhasil terbuka!");
    statusTxt.innerText = "Koneksi data siap, selamat mengobrol!";
  });
  
  dataConnection.on('data', (data) => {
    if (remoteSubTxt) {
      remoteSubTxt.innerText = data;
    }
  });
}

// 4. Proses MediaPipe SIBI (A-P) + Kata/Frasa Populer
async function predictWebcam() {
  let startTimeMs = performance.now();
  
  if (lastVideoTime !== localVideo.currentTime) {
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

      // =========================================================================
      // 📌 AREA KATA / FRASA POPULER
      // =========================================================================
      if (isThumbUp && isIndexUp && isPinkyUp && isMiddleDown && isRingDown && distThumbToIdx > 0.08) {
        detectedSign = "I LOVE YOU 🤟";
      }
      else if (isThumbUp && isIndexUp && isMiddleUp && isRingUp && isPinkyUp && distIdxToMid > 0.05) {
        detectedSign = "HALO 👋";
      }

      // =========================================================================
      // 📌 AREA ABJAD SIBI (A - P)
      // =========================================================================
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
      // Huruf K: Telunjuk & Tengah TEGAK (seperti V), Jempol masuk di antara keduanya (dekat sendi jari tengah)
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
      // Huruf O: Semua jari menekuk melengkung, ujung jempol mendekati atau menempel ke semua ujung jari (kuncup membulat)
      else if (distThumbToIdx < 0.06 && distThumbToMid < 0.06 && distThumbToPinky < 0.07) {
        detectedSign = "Huruf: O";
      }
      // Huruf M: Jari mengepal ke bawah, jempol berada di bawah tingkat jari manis (Y jempol lebih rendah/tersembunyi)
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
      /// Huruf E: Base seperti huruf B (tegak menghadap depan), tapi ujung 4 jari menekuk sedikit ke bawah
      else if (
        // 1. Jari Telunjuk menekuk sedikit (ujung [8] di bawah sendi tengah [7], tapi di atas pangkal [5])
        landmarks[8].y > landmarks[7].y && landmarks[8].y < landmarks[5].y &&
        // 2. Jari Tengah menekuk sedikit (ujung [12] di bawah sendi tengah [11], tapi di atas pangkal [9])
        landmarks[12].y > landmarks[11].y && landmarks[12].y < landmarks[9].y &&
        // 3. Jari Manis menekuk sedikit (ujung [16] di bawah sendi tengah [15], tapi di atas pangkal [13])
        landmarks[16].y > landmarks[15].y && landmarks[16].y < landmarks[13].y &&
        // 4. Jari Kelingking menekuk sedikit (ujung [20] di bawah sendi tengah [19], tapi di atas pangkal [17])
        landmarks[20].y > landmarks[19].y && landmarks[20].y < landmarks[17].y &&
        // 5. Jempol melintang menekuk di depan telapak tangan (posisi X jempol masuk ke arah dalam)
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
  
  window.requestAnimationFrame(predictWebcam);
}

// Jalankan program awal
initMediaPipe();