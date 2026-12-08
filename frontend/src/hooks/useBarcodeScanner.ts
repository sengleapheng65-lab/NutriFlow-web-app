import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatOneDReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

type ScannerDetector = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

type ScannerWindow = Window & {
  BarcodeDetector?: new (options?: { formats?: string[] }) => ScannerDetector;
};

type FacingMode = "environment" | "user";

type BarcodeScannerOptions = {
  /** Called once with the barcode text when a code is read. */
  onDetected: (barcode: string) => void;
  /** Receives user-facing status messages (camera unavailable, light errors, and so on). */
  onStatus: (message: string) => void;
};

/**
 * Live camera barcode scanning. Uses the native BarcodeDetector where the browser has one
 * and falls back to ZXing (for Safari). Owns the camera stream, torch and zoom controls.
 */
export function useBarcodeScanner({ onDetected, onStatus }: BarcodeScannerOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef(false);
  const scanInProgressRef = useRef(false);
  const scanTimerRef = useRef<number | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [facing, setFacing] = useState<FacingMode>("environment");

  // Always call the latest callbacks, even from a scan loop started on an earlier render.
  const onDetectedRef = useRef(onDetected);
  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onDetectedRef.current = onDetected;
    onStatusRef.current = onStatus;
  });

  function stop() {
    scanningRef.current = false;
    scanInProgressRef.current = false;
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    trackRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setTorchSupported(false);
    setTorchOn(false);
    setZoomSupported(false);
    setZoom(1);

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setIsOpen(false);
  }

  // Release the camera when the page unmounts.
  useEffect(() => () => stop(), []);

  async function start(facingMode: FacingMode = facing) {
    const detectorConstructor = (window as ScannerWindow).BarcodeDetector;

    if (!navigator.mediaDevices?.getUserMedia) {
      onStatusRef.current("Camera access is unavailable. Enter the barcode manually below.");
      return;
    }

    try {
      onStatusRef.current(
        detectorConstructor
          ? "Point your camera at a product barcode."
          : "Using Safari-compatible barcode scanning. Point your camera at a barcode.",
      );
      setIsOpen(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
      });

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      const capabilities = track.getCapabilities();
      setTorchSupported("torch" in capabilities && Boolean(capabilities.torch));
      setZoomSupported("zoom" in capabilities);
      if ("focusMode" in capabilities) {
        await track.applyConstraints({
          advanced: [{ focusMode: "continuous" }],
        } as unknown as MediaTrackConstraints);
      }
      scanningRef.current = true;

      const video = videoRef.current;
      if (!video) {
        stop();
        return;
      }

      video.srcObject = stream;
      await video.play();

      const detected = (barcode: string) => {
        scanningRef.current = false;
        onDetectedRef.current(barcode);
      };

      if (!detectorConstructor) {
        scanWithZxing(detected);
        return;
      }

      const detector = new detectorConstructor({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"],
      });

      const scanFrame = async () => {
        if (!scanningRef.current || !videoRef.current) return;

        if (scanInProgressRef.current) {
          scanTimerRef.current = window.setTimeout(scanFrame, 150);
          return;
        }

        scanInProgressRef.current = true;
        try {
          const results = await detector.detect(videoRef.current);
          const result = results.find((item) => item.rawValue)?.rawValue;

          if (result) {
            detected(result);
            return;
          }
        } catch {
          // Keep checking frames while camera autofocus settles.
        } finally {
          scanInProgressRef.current = false;
        }

        if (scanningRef.current) {
          scanTimerRef.current = window.setTimeout(scanFrame, 150);
        }
      };

      void scanFrame();
    } catch {
      stop();
      onStatusRef.current("Camera access was denied or unavailable. Enter the barcode manually below.");
    }
  }

  function scanWithZxing(detected: (barcode: string) => void) {
    const hints = new Map<DecodeHintType, BarcodeFormat[] | boolean>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatOneDReader(hints, {
      delayBetweenScanAttempts: 150,
    });
    const canvas = document.createElement("canvas");

    const scanOnce = () => {
      if (!scanningRef.current || !videoRef.current) return;

      const sourceVideo = videoRef.current;
      const sourceWidth = sourceVideo.videoWidth;
      const sourceHeight = sourceVideo.videoHeight;
      if (!sourceWidth || !sourceHeight) {
        scanTimerRef.current = window.setTimeout(scanOnce, 150);
        return;
      }

      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;

      // Keep the original crop first for reliable everyday scanning, then
      // retry with a larger, upscaled crop for short barcodes.
      const scanRegions = [
        { width: 0.82, height: 0.5, scale: 1 },
        { width: 0.92, height: 0.7, scale: 2 },
      ];

      for (const region of scanRegions) {
        const cropWidth = Math.floor(sourceWidth * region.width);
        const cropHeight = Math.floor(sourceHeight * region.height);
        const cropX = Math.floor((sourceWidth - cropWidth) / 2);
        const cropY = Math.floor((sourceHeight - cropHeight) / 2);
        canvas.width = cropWidth * region.scale;
        canvas.height = cropHeight * region.scale;
        context.drawImage(sourceVideo, cropX, cropY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);

        try {
          const result = reader.decodeFromCanvas(canvas);
          detected(result.getText());
          return;
        } catch {
          // Try the next crop before waiting for another frame.
        }
      }

      scanTimerRef.current = window.setTimeout(scanOnce, 150);
    };

    scanOnce();
  }

  async function flip() {
    const nextFacingMode = facing === "environment" ? "user" : "environment";
    stop();
    setFacing(nextFacingMode);
    await start(nextFacingMode);
  }

  async function toggleTorch() {
    const track = trackRef.current;
    if (!track || !torchSupported) return;

    const nextTorchState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorchState }],
      } as unknown as MediaTrackConstraints);
      setTorchOn(nextTorchState);
    } catch {
      onStatusRef.current("This camera could not change its light setting.");
    }
  }

  async function changeZoom(value: number) {
    const track = trackRef.current;
    if (!track || !zoomSupported) return;

    try {
      await track.applyConstraints({
        advanced: [{ zoom: value }],
      } as unknown as MediaTrackConstraints);
      setZoom(value);
    } catch {
      onStatusRef.current("This camera could not change its zoom.");
    }
  }

  return { videoRef, isOpen, start, stop, flip, torchSupported, torchOn, toggleTorch, zoomSupported, zoom, changeZoom };
}
