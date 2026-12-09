// Scan a table's QR code with the phone camera, right inside the website.
//
//   openQrScanner()     opens it from anywhere (the menu's order button, the header chip ...)
//   <QrScannerHost />   mounted once on customer pages (in the Header), shows it when asked
//
// Live camera scanning uses the browser's built-in BarcodeDetector when there is one (Chrome / Android)
// and the small jsQR library otherwise (iPhone Safari ...). If the camera can't be opened
// (permission blocked, old browser, not https) the customer can take a photo of the QR instead.
// A table QR holds the link /t/<number>/<token>: we open that link, and the normal
// table check (TableScan page -> server) does the rest. Nothing is trusted from the QR itself.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import Icon from "./Icon.jsx";

const OPEN_EVENT = "open-qr-scanner";
export const openQrScanner = () => window.dispatchEvent(new Event(OPEN_EVENT));

// "https://site/t/5/abc...xyz" -> "/t/5/abc...xyz"   (null when it is not a table QR)
const TABLE_PATH = /^\/t\/(\d{1,4})\/([A-Za-z0-9_-]{20,64})\/?$/;
export function tablePathFrom(text) {
  try {
    const path = new URL(String(text).trim(), window.location.origin).pathname;
    const m = path.match(TABLE_PATH);
    return m ? `/t/${m[1]}/${m[2]}` : null;
  } catch {
    return null;
  }
}

// jsQR is only downloaded when it is needed (browsers without BarcodeDetector, or a photo)
let jsQR = null;
const loadJsQr = () => (jsQR ? Promise.resolve() : import("jsqr").then((m) => { jsQR = m.default; }));

// Read a QR from an image / video frame with jsQR (call loadJsQr() first) (downscaled: faster, and still reads table QRs fine)
function decodeWithJsQr(source, width, height, canvas) {
  if (!width || !height || !jsQR) return null;
  const scale = Math.min(1, 720 / Math.max(width, height));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const result = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" });
  return result?.data || null;
}

async function makeDetector() {
  try {
    if (!("BarcodeDetector" in window)) return null;
    const formats = await window.BarcodeDetector.getSupportedFormats();
    return formats.includes("qr_code") ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

function QrScanner({ onClose }) {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileRef = useRef(null);
  const [state, setState] = useState("starting"); // starting | scanning | blocked | unsupported
  const [hint, setHint] = useState("");
  const done = useRef(false);

  // a QR was read: open it if it is a table QR, otherwise say so and keep scanning
  const handle = useCallback((text) => {
    if (done.current || !text) return false;
    const path = tablePathFrom(text);
    if (!path) {
      setHint("That isn’t a table QR code. Point the camera at the QR code on your table.");
      return false;
    }
    done.current = true;
    navigator.vibrate?.(60);
    onClose();
    navigate(path);
    return true;
  }, [navigate, onClose]);

  // live camera
  useEffect(() => {
    let stream = null;
    let timer = null;
    let stopped = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        setState("unsupported");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        if (!stopped) setState(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? "blocked" : "unsupported");
        return;
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }

      const video = videoRef.current;
      video.srcObject = stream;
      video.setAttribute("playsinline", ""); // iPhone: play inside the page, not full screen
      video.muted = true;
      try { await video.play(); } catch { /* autoplay hiccup: frames still arrive */ }
      setState("scanning");

      const detector = await makeDetector();
      if (!detector) await loadJsQr().catch(() => setHint("Couldn’t load the scanner. Check your internet and try again."));
      const tick = async () => {
        if (stopped || done.current) return;
        let text = null;
        try {
          if (video.readyState >= 2) {
            if (detector) {
              const codes = await detector.detect(video);
              text = codes[0]?.rawValue || null;
            } else {
              text = decodeWithJsQr(video, video.videoWidth, video.videoHeight, canvasRef.current);
            }
          }
        } catch { /* one bad frame: try the next */ }
        if (text && handle(text)) return;
        timer = setTimeout(tick, 180);
      };
      tick();
    }

    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop()); // camera light goes off
    };
  }, [handle]);

  // Escape closes, the page behind doesn't scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener("keydown", onKey); };
  }, [onClose]);

  // fallback: take / choose a photo of the QR code
  async function fromPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setHint("Reading the photo…");
    try {
      await loadJsQr();
      const bitmap = await createImageBitmap(file);
      const text = decodeWithJsQr(bitmap, bitmap.width, bitmap.height, canvasRef.current);
      if (!text) return setHint("No QR code found in that photo. Try again a little closer, with the whole QR code in the picture.");
      if (!handle(text)) return;
    } catch {
      setHint("Couldn’t read that photo. Please try again.");
    }
  }

  const MESSAGES = {
    blocked: "Camera access is blocked. Allow the camera for this site in your browser settings, or take a photo of the QR code instead.",
    unsupported: "Live scanning isn’t available on this browser. Take a photo of the QR code instead.",
  };

  return createPortal(
    <div className="qr-scan" role="dialog" aria-modal="true" aria-label="Scan your table’s QR code">
      <div className="qr-scan-top">
        <div>
          <strong>Scan your table’s QR code</strong>
          <small>Point your camera at the QR code on your table</small>
        </div>
        <button className="qr-scan-close" onClick={onClose} aria-label="Close scanner"><Icon name="close" size={22} /></button>
      </div>

      <div className="qr-scan-view">
        <video ref={videoRef} className={state === "scanning" ? "on" : ""} playsInline muted />
        {(state === "starting" || state === "scanning") && (
          <div className="qr-scan-frame" aria-hidden="true"><i /><i /><i /><i />{state === "scanning" && <b className="qr-scan-line" />}</div>
        )}
        {state === "starting" && <p className="qr-scan-msg">Opening the camera…</p>}
        {MESSAGES[state] && (
          <div className="qr-scan-msg box">
            <Icon name="camera" size={30} />
            <p>{MESSAGES[state]}</p>
          </div>
        )}
      </div>

      <div className="qr-scan-bottom">
        {hint && <p className="qr-scan-hint" role="status">{hint}</p>}
        <button className={state === "blocked" || state === "unsupported" ? "btn block" : "btn ghost block qr-scan-photo"} onClick={() => fileRef.current?.click()}>
          <Icon name="camera" size={18} /> Take a photo instead
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={fromPhoto} />
      </div>
      <canvas ref={canvasRef} hidden />
    </div>,
    document.body
  );
}

export function QrScannerHost() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  return open ? <QrScanner onClose={close} /> : null;
}
