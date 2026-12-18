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
  hint = '',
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
  const phoneCameraRef = useRef<HTMLInputElement>(null);
  const photoToken = useRef(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [nativeCamera, setNativeCamera] = useState(false);
  const preview = value || storedSrc || '';

  useEffect(() => {
    setNativeCamera(prefersNativeCamera());
  }, []);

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

  function openCamera() {
    setCameraError('');
    if (prefersNativeCamera()) {
      phoneCameraRef.current?.click();
      return;
    }
    void start();
  }

  async function usePhonePhoto(file: File | null) {
    if (!file) return;
    const token = ++photoToken.current;
    setCapturing(true);
    setCameraError('');
    try {
      const dataUrl = await fileToSquareJpeg(file);
      if (token !== photoToken.current) return;
      onChange(dataUrl, null);
      setCapturing(false);
      if (window.isSecureContext && navigator.geolocation) {
        const position = await readPhotoGeo().catch(() => null);
        if (position && token === photoToken.current) onChange(dataUrl, position);
      }
    } catch (err) {
      if (token === photoToken.current) {
        setCameraError(err instanceof Error ? err.message : 'The photograph could not be read.');
      }
    } finally {
      if (token === photoToken.current) setCapturing(false);
    }
  }

  async function start() {
    setCameraError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setNativeCamera(true);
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
    photoToken.current += 1;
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
        hint ? <p className="hint">{hint}</p> : null
      )}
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
            {nativeCamera ? (
              <label className={`btn btn-secondary camera-launch${capturing ? ' is-disabled' : ''}`}>
                {capturing ? 'Reading photograph…' : preview ? 'Retake photograph' : 'Open camera'}
                <input
                  ref={phoneCameraRef}
                  className="camera-launch-input"
                  type="file"
                  accept="image/*"
                  capture="user"
                  disabled={capturing}
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = '';
                    void usePhonePhoto(file);
                  }}
                />
              </label>
            ) : (
              <button className="btn btn-secondary" type="button" disabled={capturing} onClick={openCamera}>
                {capturing ? 'Reading photograph…' : preview ? 'Retake photograph' : 'Open camera'}
              </button>
            )}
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

function prefersNativeCamera() {
  if (typeof window === 'undefined') return false;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const webcam = window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);
  return mobile || !webcam;
}

function fileToSquareJpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        if (side < 2) {
          reject(new Error('The photograph could not be read.'));
          return;
        }
        const size = 480;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('The photograph could not be read.'));
          return;
        }
        const sx = (image.naturalWidth - side) / 2;
        const sy = (image.naturalHeight - side) / 2;
        context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        reject(new Error('The photograph could not be read.'));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The photograph could not be read.'));
    };
    image.src = url;
  });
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
