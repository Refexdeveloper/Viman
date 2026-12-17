'use client';

import { useEffect, useRef, useState } from 'react';

export type PhotoGeo = { latitude: number; longitude: number };

export function PhotoCapture({
  value,
  storedSrc,
  geo,
  error,
  onChange,
  onClear,
  label = 'Photograph',
  hint = 'A photograph is required. Location is captured with the photo.',
  required = false,
}: {
  value: string;
  storedSrc?: string;
  geo?: PhotoGeo | null;
  error?: string;
  onChange: (dataUrl: string, geo: PhotoGeo | null) => void;
  onClear?: () => void;
  label?: string;
  hint?: string;
  required?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [capturing, setCapturing] = useState(false);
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
    onChange('', null);
    onClear?.();
  }

  async function capture() {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth < 2) {
      setCameraError('The camera is not ready.');
      return;
    }
    setCapturing(true);
    setCameraError('');
    try {
      const position = await readPhotoGeo();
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
      onChange(canvas.toDataURL('image/jpeg', 0.82), position);
      stop();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Location could not be read for this photograph.');
    } finally {
      setCapturing(false);
    }
  }

  const message = error || cameraError;

  return (
    <div className="field">
      <span>
        {label}
        {required ? <em className="req"> *</em> : null}
      </span>
      {stream ? (
        <div className="photo-frame">
          <video ref={videoRef} autoPlay playsInline muted />
        </div>
      ) : preview ? (
        <div className="photo-frame">
          <img src={preview} alt="Visitor photograph" />
        </div>
      ) : (
        <p className="hint">{hint}</p>
      )}
      {geo && value ? (
        <p className="hint mono">
          Photo location: {geo.latitude.toFixed(5)}, {geo.longitude.toFixed(5)}
        </p>
      ) : null}
      <div className="actions" style={{ marginTop: 8 }}>
        {stream ? (
          <>
            <button className="btn btn-primary" type="button" disabled={capturing} onClick={() => void capture()}>
              {capturing ? 'Capturing…' : 'Take photograph'}
            </button>
            <button className="btn btn-secondary" type="button" disabled={capturing} onClick={stop}>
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

function readPhotoGeo(): Promise<PhotoGeo> {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('This browser cannot read location. Use HTTPS or allow location access.'));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = pos.coords.latitude;
        const longitude = pos.coords.longitude;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          reject(new Error('Location could not be read for this photograph.'));
          return;
        }
        resolve({ latitude, longitude });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Allow location access so the photograph can store latitude and longitude.'));
          return;
        }
        reject(new Error('Location could not be read for this photograph. Try again near a window or with GPS on.'));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}
