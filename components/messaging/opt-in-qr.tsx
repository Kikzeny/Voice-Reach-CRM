"use client";
import { QRCodeCanvas } from "qrcode.react";
import { useRef, useEffect, useState } from "react";
export function OptInQR({ path }: { path: string }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  if (!origin || !/^\/b\/sms\/[a-z0-9-]+$/i.test(path)) return null;
  const url = origin + path;
  return (
    <div className="grid w-full min-w-0 gap-2">
      <QRCodeCanvas
        ref={qr}
        title="Scan to review SMS consent"
        value={url}
        size={384}
        level="M"
        marginSize={4}
        style={{ width: 164, height: 164 }}
      />
      <span className="break-all">{url}</span>
      <button
        type="button"
        className="justify-self-start underline"
        onClick={() => {
          if (!qr.current) return;
          const a = document.createElement("a");
          a.href = qr.current.toDataURL("image/png");
          a.download = "sms-opt-in.png";
          a.click();
        }}
      >
        Download QR code
      </button>
    </div>
  );
}
