import type { Language } from '../types';

export type CameraErrorCode =
  | 'INSECURE_CONTEXT'
  | 'UNSUPPORTED_API'
  | 'PERMISSION_DENIED'
  | 'POLICY_BLOCKED'
  | 'NO_CAMERA_FOUND'
  | 'CAMERA_BUSY'
  | 'OVERCONSTRAINED'
  | 'UNKNOWN_ERROR';

export interface ClassifiedCameraError {
  code: CameraErrorCode;
  messageEn: string;
  messageUrdu: string;
}

export function isSecureCameraContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.isSecureContext === 'boolean') return window.isSecureContext;
  const proto = window.location?.protocol;
  const host = window.location?.hostname;
  return proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
}

export function stopMediaStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop errors
      }
    });
  } catch {
    // Ignore stream iteration errors
  }
}

export function isVideoFrameReady(
  video: Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight' | 'readyState'> | null | undefined
): boolean {
  if (!video) return false;
  return video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2;
}

export function classifyCameraError(err: unknown): ClassifiedCameraError {
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';

  if (name === 'SecurityError' || /permissions policy|feature policy|disallowed by/i.test(msg)) {
    const isPolicy = /permissions policy|feature policy|disallowed by/i.test(msg);
    return {
      code: isPolicy ? 'POLICY_BLOCKED' : 'INSECURE_CONTEXT',
      messageEn: isPolicy
        ? 'Camera access is blocked by the browser or site permissions policy. Please use "Select Images from Device" or refresh after updating site settings.'
        : 'Camera requires a secure HTTPS connection. Please open the site over HTTPS or choose images from your device.',
      messageUrdu: isPolicy
        ? 'براؤزر یا سائٹ کی اجازت کی پالیسی کی وجہ سے کیمرہ بلاک ہے۔ براہ کرم "ڈیوائس سے تصاویر منتخب کریں" استعمال کریں۔'
        : 'کیمرہ استعمال کرنے کے لیے محفوظ HTTPS کنکشن ضروری ہے۔ براہ کرم ڈیوائس سے تصویر منتخب کریں۔',
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'PERMISSION_DENIED',
      messageEn:
        'Camera permission was denied. To enable it, open your browser/Android site settings (lock icon in the address bar -> Permissions -> Camera -> Allow) and retry, or select images from your device.',
      messageUrdu:
        'کیمرہ کی اجازت مسترد کر دی گئی۔ اجازت دینے کے لیے براؤزر/اینڈرائیڈ کی سائٹ سیٹنگز میں کیمرہ آن کریں اور دوبارہ کوشش کریں، یا ڈیوائس سے تصویر منتخب کریں۔',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NO_CAMERA_FOUND',
      messageEn: 'No camera device was detected on this device. Please select images from your device storage.',
      messageUrdu: 'اس ڈیوائس پر کوئی کیمرہ دستیاب نہیں ملا۔ براہ کرم ڈیوائس سے تصویر منتخب کریں۔',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'CAMERA_BUSY',
      messageEn: 'Camera is currently in use by another application or could not start. Close other camera apps and retry, or select from device.',
      messageUrdu: 'کیمرہ اس وقت کسی دوسری ایپ کے زیرِ استعمال ہے۔ دوسری ایپس بند کر کے دوبارہ کوشش کریں یا ڈیوائس سے تصویر منتخب کریں۔',
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      code: 'OVERCONSTRAINED',
      messageEn: 'Requested camera mode is not supported on this device. Try switching camera or selecting from device.',
      messageUrdu: 'مطلوبہ کیمرہ موڈ اس ڈیوائس پر دستیاب نہیں۔ کیمرہ تبدیل کریں یا ڈیوائس سے تصویر منتخب کریں۔',
    };
  }

  return {
    code: 'UNKNOWN_ERROR',
    messageEn: 'Unable to start camera preview. Please check camera permissions or select images from your device.',
    messageUrdu: 'کیمرہ شروع نہیں ہو سکا۔ براہ کرم کیمرہ کی اجازت چیک کریں یا ڈیوائس سے تصویر منتخب کریں۔',
  };
}

export function getCameraErrorMessage(err: unknown, language: Language): string {
  const classified = classifyCameraError(err);
  return language === 'ur' ? classified.messageUrdu : classified.messageEn;
}
