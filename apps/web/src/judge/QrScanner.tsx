import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Button, Icon, Spinner } from "../components/ui";

/** Frames are downscaled to this width before decoding — plenty for a card QR. */
const DECODE_WIDTH = 640;

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "لم يُسمح للمتصفّح باستعمال الكاميرا. اسمح بذلك من إعدادات الموقع، أو أدخل رمز التحقّق المكتوب على البطاقة.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "لم نجد كاميرا على هذا الجهاز. أدخل رمز التحقّق المكتوب على البطاقة.";
  }
  if (name === "NotReadableError") {
    return "الكاميرا مستعملة من تطبيق آخر. أغلقه ثم أعد المحاولة، أو أدخل رمز التحقّق.";
  }
  return "تعذّر تشغيل الكاميرا. أدخل رمز التحقّق المكتوب على البطاقة.";
}

/**
 * Full-screen camera overlay that reads one QR code and reports its text.
 * Decoding runs in a requestAnimationFrame loop over a downscaled canvas.
 */
export function QrScanner({
  onResult,
  onClose,
}: {
  onResult: (text: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    let done = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    setError(null);
    setReady(false);

    const tick = () => {
      if (stopped || done) return;
      const video = videoRef.current;
      if (video && ctx && video.readyState >= 2 && video.videoWidth > 0) {
        const scale = Math.min(1, DECODE_WIDTH / video.videoWidth);
        const w = Math.round(video.videoWidth * scale);
        const h = Math.round(video.videoHeight * scale);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const image = ctx.getImageData(0, 0, w, h);
        const code = jsQR(image.data, w, h, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          done = true;
          onResultRef.current(code.data);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          "هذا المتصفّح لا يتيح الكاميرا (يلزم اتصال آمن https). أدخل رمز التحقّق المكتوب على البطاقة.",
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setReady(true);
        frame = requestAnimationFrame(tick);
      } catch (e) {
        if (!stopped) setError(cameraErrorMessage(e));
      }
    }

    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="مسح رمز QR"
      dir="rtl"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="font-headline-md text-lg">مسح رمز البطاقة</p>
        <button
          onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-pill bg-white/10 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          aria-label="إغلاق"
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${error ? "hidden" : ""}`}
        />

        {!error ? (
          <>
            {/* The frame the judge aims the card's QR into. */}
            <div
              className="pointer-events-none absolute aspect-square w-[min(70vw,60vh)] rounded-xl border-2 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]"
              aria-hidden
            />
            {!ready ? (
              <div className="absolute flex flex-col items-center gap-3">
                <Spinner className="h-8 w-8" />
                <p className="font-body-md text-sm">جارٍ تشغيل الكاميرا…</p>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex max-w-sm flex-col items-center gap-4 px-6 text-center">
            <Icon name="no_photography" className="text-[48px] text-white/70" />
            <p className="font-body-md text-base leading-relaxed" role="alert">
              {error}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                variant="outline"
                className="min-h-[44px] border-white/60 text-white hover:bg-white/10"
                icon="refresh"
                onClick={() => setAttempt((n) => n + 1)}
              >
                إعادة المحاولة
              </Button>
              <Button className="min-h-[44px]" icon="keyboard" onClick={onClose}>
                إدخال الرمز يدويًا
              </Button>
            </div>
          </div>
        )}
      </div>

      {!error ? (
        <p className="px-6 py-4 text-center font-body-md text-sm text-white/80">
          وجّه الكاميرا نحو رمز QR المطبوع على بطاقة المحكّم.
        </p>
      ) : null}
    </div>
  );
}
