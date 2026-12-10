'use client';

import { useEffect, useRef, useState } from 'react';

export function PhotoCapture({
  value,
  storedSrc,
  error,
  onChange,
  onClear,
}: {
  value: string;
  storedSrc?: string;
  error?: string;
  onChange: (dataUrl: string) => void;
  onClear?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState('');
  const preview = value || storedSrc || '';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  async function start() {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser cannot use the camera.');
      return;
    }
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      setStream(next);
    } catch {
      setCameraError('The camera could not be started.');
    }
  }

  function stop() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }

  function clear() {
    stop();
    onChange('');
    onClear?.();
  }

  function capture() {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth < 2) {
      setCameraError('The camera is not ready.');
      return;
    }
    const canvas = document.createElement('canvas');
    const size = 480;
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return;
    const side = Math.min(video.videoWidth, video.videoHeight);
    const sx = (video.videoWidth - side) / 2;
    const sy = (video.videoHeight - side) / 2;
    context.drawImage(video, sx, sy, side, side, 0, 0, size, size);
    onChange(canvas.toDataURL('image/jpeg', 0.82));
    setCameraError('');
    stop();
  }

  const message = error || cameraError;

  return (
    <div className="field">
      <span>Photograph</span>
      {stream ? (
        <div className="photo-frame">
          <video ref={videoRef} autoPlay playsInline muted />
        </div>
      ) : preview ? (
        <div className="photo-frame">
          <img src={preview} alt="Visitor photograph" />
        </div>
      ) : (
        <p className="hint">A photograph is required.</p>
      )}
      <div className="actions" style={{ marginTop: 8 }}>
        {stream ? (
          <>
            <button className="btn btn-primary" type="button" onClick={capture}>
              Take photograph
            </button>
            <button className="btn btn-secondary" type="button" onClick={stop}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-secondary" type="button" onClick={start}>
              {preview ? 'Retake photograph' : 'Open camera'}
            </button>
            {preview ? (
              <button className="btn btn-secondary" type="button" onClick={clear}>
                Clear photograph
              </button>
            ) : null}
          </>
        )}
      </div>
      {message ? <span className="field-error">{message}</span> : null}
    </div>
  );
}
