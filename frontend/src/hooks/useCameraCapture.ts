import { useEffect, useRef, useState } from "react";

type FacingMode = "environment" | "user";

type CameraCaptureOptions = {
  /** Extra video constraints, such as a preferred resolution. */
  video?: MediaTrackConstraints;
  /** Receives user-facing status messages. */
  onStatus: (message: string) => void;
  messages: {
    unavailable: string;
    denied: string;
    captureFailed: string;
  };
};

const PLAY_BLOCKED_MESSAGE = "Tap the camera preview or allow camera access in Safari.";

/**
 * A live camera preview that can take a still photo. Owns the media stream, the
 * front/back camera choice, and the hidden canvas used to grab a frame.
 */
export function useCameraCapture({ video, onStatus, messages }: CameraCaptureOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [facing, setFacing] = useState<FacingMode>("environment");

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  });

  // Attach the stream once the <video> element has rendered.
  useEffect(() => {
    if (!isOpen) return;
    const element = videoRef.current;
    const stream = streamRef.current;
    if (!element || !stream) return;

    element.srcObject = stream;
    void element.play().catch(() => onStatusRef.current(PLAY_BLOCKED_MESSAGE));
  }, [isOpen]);

  function stop() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsOpen(false);
  }

  // Release the camera when the page unmounts.
  useEffect(() => () => stop(), []);

  /** Opens the camera. Resolves to false if it is unavailable or the user denied access. */
  async function open(facingMode: FacingMode = facing): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      onStatusRef.current(messages.unavailable);
      return false;
    }

    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { ...video, facingMode: { ideal: facingMode } },
        audio: false,
      });
      setIsOpen(true);
      return true;
    } catch {
      onStatusRef.current(messages.denied);
      stop();
      return false;
    }
  }

  /** Switches between the front and back camera. */
  async function flip(): Promise<boolean> {
    const nextFacingMode = facing === "environment" ? "user" : "environment";
    stop();
    setFacing(nextFacingMode);
    return open(nextFacingMode);
  }

  /** Grabs the current frame as a JPEG file and closes the camera. Resolves to null on failure. */
  function capture(fileName: string, quality: number): Promise<File | null> {
    const element = videoRef.current;
    const canvas = canvasRef.current;
    if (!element || !canvas || !element.videoWidth || !element.videoHeight) return Promise.resolve(null);

    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) return Promise.resolve(null);
    context.drawImage(element, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          onStatusRef.current(messages.captureFailed);
          resolve(null);
          return;
        }
        stop();
        resolve(new File([blob], fileName, { type: "image/jpeg" }));
      }, "image/jpeg", quality);
    });
  }

  return { videoRef, canvasRef, isOpen, open, stop, flip, capture };
}
