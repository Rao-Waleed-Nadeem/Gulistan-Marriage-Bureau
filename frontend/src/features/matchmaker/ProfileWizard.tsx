import React, { useState, useRef, useEffect } from 'react';
import { ProfileRecord, SiblingRecord, PropertyDetails, Language, MaritalStatus, Gender } from '../../types';
import { translations } from '../../i18n/translations';
import { EDUCATION_LEVEL_OPTIONS, getEducationLevelLabel } from '../../data/educationLevels';
import { convertMarlaToKanal } from '../../utils/units';
import { AuthSession } from '../../lib/auth';
import { getClientConfig } from '../../lib/config';
import {
  generateReferenceCode,
  isCanonicalUuid,
  toTitleCaseInput,
  formatFixedHeight,
  parseFixedHeightParts,
  isValidPersonName,
  isValidTaxonomyText,
  isValidCareerEduText,
  isValidGeneralNotesText,
  validateSiblingRecord,
  validatePreferencesInput,
} from '../../lib/profiles';
import { validatePhotoFile, ALLOWED_MIME_TYPES } from '../../lib/photos';
import {
  isSecureCameraContext,
  stopMediaStreamTracks,
  isVideoFrameReady,
  getCameraErrorMessage,
} from '../../lib/camera';
import { 
  User, 
  Briefcase, 
  Users, 
  Home, 
  Camera, 
  Upload,
  Heart, 
  CheckCircle, 
  Plus, 
  Trash2, 
  ArrowLeft, 
  ArrowRight, 
  Save, 
  ShieldCheck,
  AlertCircle
} from 'lucide-react';

interface ProfileWizardProps {
  language: Language;
  session?: AuthSession | null;
  isExternalPartner?: boolean;
  onSaveProfile: (profile: ProfileRecord, photoFiles?: File[]) => void;
  onCancel: () => void;
}

export const ProfileWizard: React.FC<ProfileWizardProps> = ({
  language,
  session = null,
  isExternalPartner = false,
  onSaveProfile,
  onCancel,
}) => {
  const t = translations[language];
  const [currentStep, setCurrentStep] = useState(1);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedPhotos, setSelectedPhotos] = useState<Array<{ id: string; file: File; previewUrl: string }>>([]);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [prefCitiesText, setPrefCitiesText] = useState('');
  const devicePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const stopCameraStream = () => {
    cameraRequestIdRef.current += 1;
    stopMediaStreamTracks(cameraStreamRef.current);
    cameraStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (isMountedRef.current) {
      setIsCameraReady(false);
      setIsCameraStarting(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCameraStream();
    };
  }, []);

  // Form State (Blank/Unknown defaults per PROF-02 & P1-08: never fabricate facts or consent)
  const [formData, setFormData] = useState<Partial<ProfileRecord>>({
    fullName: '',
    displayName: '',
    gender: undefined,
    age: undefined,
    height: '',
    maritalStatus: undefined,
    religion: '',
    aqeedah: '',
    caste: '',
    subCaste: '',
    educationLevel: '',
    education: '',
    educationField: '',
    occupation: '',
    jobTitle: '',
    monthlyIncomePKR: undefined,
    monthlyIncomeDisclosed: false,
    hometown: '',
    currentCity: '',
    residenceArea: '',
    photoUrl: '',
    photoPermissionGranted: false,
    representativeConsentCertified: false,
    fatherStatus: undefined,
    fatherOccupation: '',
    motherStatus: undefined,
    motherOccupation: '',
    siblings: [],
    familyBackgroundNotes: '',
    property: undefined,
    properties: [],
    preferences: {
      ageMin: 0,
      ageMax: 0,
      heightMin: '',
      maritalStatus: [],
      religion: '',
      aqeedah: '',
      caste: '',
      educationMin: '',
      preferredOccupations: [],
      cityPreferences: [],
      propertyExpectation: '',
      familyArrangement: 'any',
      relocationPreference: 'willing_to_relocate',
      workAfterMarriagePreference: 'optional',
      criteriaClassifications: {},
    },
    contactPerson: '',
    contactPhone: '',
    preferredContactMethod: 'whatsapp',
    source: 'walk_in',
    status: 'pending_review',
  });

  // Land calculation preview
  const marlaInput = formData.properties?.[0]?.areaMarlas || formData.property?.areaMarlas || 0;
  const landCalc = convertMarlaToKanal(marlaInput);

  // Sibling management (P1-08: no fabricated sibling defaults)
  const handleAddSibling = () => {
    const newSib: SiblingRecord = {
      id: `sib-${Date.now()}`,
      relation: 'brother',
      name: '',
      age: undefined,
      maritalStatus: 'never_married',
      occupation: '',
      education: '',
      marriageDetails: '',
      childrenCount: 0,
    };
    setFormData({
      ...formData,
      siblings: [...(formData.siblings || []), newSib],
    });
  };

  const handleRemoveSibling = (id: string) => {
    setFormData({
      ...formData,
      siblings: (formData.siblings || []).filter((s) => s.id !== id),
    });
  };

  const handleUpdateSibling = (id: string, field: keyof SiblingRecord, value: any) => {
    setFormData({
      ...formData,
      siblings: (formData.siblings || []).map((s) => (s.id === id ? { ...s, [field]: value } : s)),
    });
  };

  // Preference criteria classification updater
  const handleUpdateClassification = (
    key: string,
    importance: 'mandatory' | 'preferred' | 'acceptable_range' | 'unknown' | 'not_disclosed'
  ) => {
    const prefs = formData.preferences || ({} as any);
    const classifications = { ...(prefs.criteriaClassifications || {}), [key]: importance };
    setFormData({
      ...formData,
      preferences: {
        ...prefs,
        criteriaClassifications: classifications,
      },
    });
  };

  // Step Validation
  const validateStep = (step: number): boolean => {
    setValidationError(null);
    if (step === 1) {
      if (!formData.fullName || formData.fullName.trim().length < 2) {
        setValidationError(language === 'ur' ? 'براہ کرم امیدوار کا پورا نام درج فرمائیں (کم از کم ۲ حروف)۔' : 'Please provide full name (at least 2 characters).');
        return false;
      }
      if (!isValidPersonName(formData.fullName)) {
        setValidationError(language === 'ur' ? 'مکمل نام میں نمبر یا غیر مجاز علامات شامل نہیں ہو سکتیں۔' : 'Full name may only contain letters, spaces, dots, hyphens, and parentheses (no numbers or special symbols).');
        return false;
      }
      if (formData.displayName && formData.displayName.trim() && !isValidPersonName(formData.displayName)) {
        setValidationError(language === 'ur' ? 'ظاہری نام میں نمبر یا غیر مجاز علامات شامل نہیں ہو سکتیں۔' : 'Display name must not contain numbers or disallowed special symbols.');
        return false;
      }
      if (!formData.gender) {
        setValidationError(language === 'ur' ? 'براہ کرم جنس کا انتخاب فرمائیں۔' : 'Please select gender.');
        return false;
      }
      if (!formData.age || isNaN(formData.age) || formData.age < 18 || formData.age > 100) {
        setValidationError(language === 'ur' ? 'براہ کرم موزوں عمر درج فرمائیں (۱۸ سے ۱۰۰ سال)۔' : 'Please provide a valid age between 18 and 100.');
        return false;
      }
      const heightParts = parseFixedHeightParts(formData.height);
      if (heightParts.feet === '' || heightParts.inches === '') {
        setValidationError(language === 'ur' ? 'براہ کرم قد کے لیے فٹ اور انچ دونوں منتخب فرمائیں۔' : 'Please select both fixed feet and inches for height.');
        return false;
      }
      if (!formData.maritalStatus) {
        setValidationError(language === 'ur' ? 'براہ کرم ازدواجی حیثیت منتخب فرمائیں۔' : 'Please select marital status.');
        return false;
      }
      if (!formData.religion || !formData.religion.trim()) {
        setValidationError(language === 'ur' ? 'براہ کرم مذہب منتخب فرمائیں۔' : 'Please select religion.');
        return false;
      }
      if (!formData.aqeedah || !formData.aqeedah.trim()) {
        setValidationError(language === 'ur' ? 'براہ کرم مسلک / عقیدہ درج فرمائیں۔' : 'Please enter aqeedah / sect.');
        return false;
      }
      if (!isValidTaxonomyText(formData.aqeedah)) {
        setValidationError(language === 'ur' ? 'مسلک / عقیدہ میں نمبر یا غیر مجاز علامات ممنوع ہیں۔' : 'Aqeedah / sect may only contain letters, spaces, (), -, /, and dots.');
        return false;
      }
      if (!formData.caste || formData.caste.trim().length < 2) {
        setValidationError(language === 'ur' ? 'براہ کرم ذات / برادری کا اندراج فرمائیں۔' : 'Please provide caste / lineage.');
        return false;
      }
      if (!isValidTaxonomyText(formData.caste)) {
        setValidationError(language === 'ur' ? 'ذات / برادری میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔' : 'Caste may only contain letters, spaces, (), -, /, and dots (no numbers or special symbols).');
        return false;
      }
      if (!formData.hometown || formData.hometown.trim().length < 2 || !isValidTaxonomyText(formData.hometown)) {
        setValidationError(language === 'ur' ? 'براہ کرم درست آبائی شہر درج فرمائیں (صرف حروف)۔' : 'Please enter a valid hometown (letters only).');
        return false;
      }
      if (!formData.currentCity || formData.currentCity.trim().length < 2 || !isValidTaxonomyText(formData.currentCity)) {
        setValidationError(language === 'ur' ? 'براہ کرم درست موجودہ شہر درج فرمائیں (صرف حروف)۔' : 'Please enter a valid current city (letters only).');
        return false;
      }
      if (!formData.residenceArea || formData.residenceArea.trim().length < 2 || !isValidCareerEduText(formData.residenceArea)) {
        setValidationError(language === 'ur' ? 'براہ کرم رہائشی علاقہ درج فرمائیں (جیسے DHA Phase 5)۔' : 'Please enter a valid residence area (e.g. DHA Phase 5).');
        return false;
      }
    } else if (step === 2) {
      if (!formData.educationLevel || !formData.educationLevel.trim()) {
        setValidationError(language === 'ur' ? 'براہ کرم تعلیمی سطح (درجہ) منتخب فرمائیں۔' : 'Please select an education level.');
        return false;
      }
      if (!formData.education || formData.education.trim().length < 2 || !isValidCareerEduText(formData.education)) {
        setValidationError(language === 'ur' ? 'براہ کرم درست ڈگری پروگرام / اسپیشلائزیشن درج فرمائیں۔' : 'Please enter a valid degree program / specialization.');
        return false;
      }
      if (!formData.educationField || formData.educationField.trim().length < 2 || !isValidCareerEduText(formData.educationField)) {
        setValidationError(language === 'ur' ? 'براہ کرم درست تعلیمی شعبہ درج فرمائیں۔' : 'Please enter a valid field of study / major.');
        return false;
      }
      if (!formData.occupation || formData.occupation.trim().length < 2 || !isValidCareerEduText(formData.occupation)) {
        setValidationError(language === 'ur' ? 'براہ کرم درست موجودہ پیشہ درج فرمائیں۔' : 'Please enter a valid occupation.');
        return false;
      }
      if (formData.monthlyIncomePKR === undefined || formData.monthlyIncomePKR === null || isNaN(formData.monthlyIncomePKR) || formData.monthlyIncomePKR < 0) {
        setValidationError(
          language === 'ur'
            ? 'براہ کرم ماہانہ آمدنی (PKR) درج فرمائیں (رازداری کے لیے خفیہ رکھنے کا انتخاب نیچے موجود ہے)۔'
            : 'Monthly income (PKR) is required (you can choose "Do not disclose" below for privacy).'
        );
        return false;
      }
    } else if (step === 3) {
      if (!formData.fatherStatus || !['alive', 'deceased'].includes(formData.fatherStatus)) {
        setValidationError(
          language === 'ur'
            ? 'براہ کرم والد کی حیثیت (حیات یا مرحوم) منتخب فرمائیں۔'
            : "Please select father's status (Alive or Deceased)."
        );
        return false;
      }
      if (!formData.fatherOccupation || formData.fatherOccupation.trim().length < 2 || !isValidCareerEduText(formData.fatherOccupation)) {
        setValidationError(
          language === 'ur'
            ? 'والد کا درست پیشہ درج کرنا لازمی ہے (مرحوم ہونے کی صورت میں سابقہ پیشہ درج کریں)۔'
            : "Father's valid occupation is required (even if deceased, enter previous occupation)."
        );
        return false;
      }
      if (!formData.motherStatus || !['alive', 'deceased'].includes(formData.motherStatus)) {
        setValidationError(
          language === 'ur'
            ? 'براہ کرم والدہ کی حیثیت (حیات یا مرحومہ) منتخب فرمائیں۔'
            : "Please select mother's status (Alive or Deceased)."
        );
        return false;
      }
      if (!formData.motherOccupation || formData.motherOccupation.trim().length < 2 || !isValidCareerEduText(formData.motherOccupation)) {
        setValidationError(
          language === 'ur'
            ? 'والدہ کا درست پیشہ درج کرنا لازمی ہے (مرحومہ ہونے کی صورت میں سابقہ پیشہ درج کریں)۔'
            : "Mother's valid occupation is required (even if deceased, enter previous occupation)."
        );
        return false;
      }
      if (formData.familyBackgroundNotes && !isValidGeneralNotesText(formData.familyBackgroundNotes)) {
        setValidationError(
          language === 'ur'
            ? 'خاندانی پس منظر کے نوٹس میں غیر مجاز علامات شامل ہیں۔'
            : 'Family background notes contain disallowed markup or control characters.'
        );
        return false;
      }
      if (formData.siblings && formData.siblings.length > 0) {
        for (let i = 0; i < formData.siblings.length; i++) {
          const sib = formData.siblings[i];
          const sibErrors = validateSiblingRecord(sib);
          if (sibErrors.length > 0) {
            const firstErr = sibErrors[0];
            setValidationError(
              language === 'ur'
                ? `بہن/بھائی #${i + 1}: ${firstErr.messageUrdu}`
                : `Sibling #${i + 1}: ${firstErr.messageEn}`
            );
            return false;
          }
        }
      }
      if (!isExternalPartner) {
        if (!formData.contactPerson || formData.contactPerson.trim().length < 2 || !isValidPersonName(formData.contactPerson)) {
          setValidationError(language === 'ur' ? 'براہ کرم درست رابطہ کار کا نام درج فرمائیں (صرف حروف)۔' : 'Please enter a valid contact person name (letters only).');
          return false;
        }
        if (!formData.contactPhone || !/^\+?[0-9]+( [0-9]+)?$/.test(formData.contactPhone.trim()) || formData.contactPhone.replace(/\D/g, '').length < 7 || formData.contactPhone.replace(/\D/g, '').length > 15) {
          setValidationError(language === 'ur' ? 'براہ کرم درست رابطہ فون نمبر درج فرمائیں (کم از کم ۷ ہندسے)۔' : 'Please enter a valid contact phone number (at least 7 digits).');
          return false;
        }
      }
    } else if (step === 5) {
      if (selectedPhotos.length > 0 && (!formData.photoPermissionGranted || !formData.representativeConsentCertified)) {
        setValidationError(
          language === 'ur'
            ? 'تصویر منتخب کرنے یا کیمرے سے لینے کے بعد دونوں رضامندی کے چیک باکسز کی تصدیق لازمی ہے۔'
            : 'When selecting or capturing a photo, both photo permission and legal consent checkboxes must be verified before proceeding.'
        );
        return false;
      }
      if (!formData.representativeConsentCertified) {
        setValidationError(
          language === 'ur'
            ? 'امیدوار / سرپرست کی رضامندی کی قانونی تصدیق لازمی ہے (OPEN-004)۔'
            : 'Legal certification of candidate/guardian consent is required (OPEN-004).'
        );
        return false;
      }
    } else if (step === 6) {
      const prefErrors = validatePreferencesInput(formData.preferences || {});
      if (prefErrors.length > 0) {
        setValidationError(language === 'ur' ? prefErrors[0].messageUrdu : prefErrors[0].messageEn);
        return false;
      }
    }
    return true;
  };

  const addValidatedPhotoFiles = (files: FileList | File[] | null | undefined) => {
    if (!files) return;
    setValidationError(null);
    const list = Array.from(files);
    const nextPhotos: Array<{ id: string; file: File; previewUrl: string }> = [];
    for (const file of list) {
      const check = validatePhotoFile({ name: file.name, size: file.size, type: file.type });
      if (!check.valid) {
        setValidationError(language === 'ur' ? check.error!.messageUrdu : check.error!.messageEn);
        return;
      }
      nextPhotos.push({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (nextPhotos.length > 0) {
      setSelectedPhotos((prev) => [...prev, ...nextPhotos]);
      setFormData((prev) => ({ ...prev, photoUrl: '' }));
    }
  };

  const handleRemovePhoto = (photoId: string) => {
    setSelectedPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const startLiveCamera = async (facing: 'environment' | 'user' = cameraFacingMode) => {
    setCameraError(null);
    setValidationError(null);

    if (!isSecureCameraContext()) {
      setCameraError(
        language === 'ur'
          ? 'کیمرہ استعمال کرنے کے لیے محفوظ HTTPS کنکشن ضروری ہے۔ براہ کرم ڈیوائس سے تصاویر منتخب کریں۔'
          : 'Camera requires a secure HTTPS connection. Please open the app over HTTPS or select images from your device.'
      );
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        language === 'ur'
          ? 'اس براؤزر میں براہِ راست کیمرہ سپورٹ موجود نہیں۔ براہ کرم ڈیوائس سے تصاویر منتخب کریں۔'
          : 'Live camera API is unavailable in this browser. Please select images from your device.'
      );
      cameraPhotoInputRef.current?.click();
      return;
    }

    stopCameraStream();
    const requestId = ++cameraRequestIdRef.current;
    setIsCameraStarting(true);
    setIsCameraReady(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing } },
        audio: false,
      });

      if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
        stopMediaStreamTracks(stream);
        return;
      }

      cameraStreamRef.current = stream;
      setCameraFacingMode(facing);
      setIsCameraOpen(true);
      setIsCameraStarting(false);

      requestAnimationFrame(() => {
        if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
          stopMediaStreamTracks(stream);
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.play().catch(() => {});
          if (isVideoFrameReady(video)) {
            setIsCameraReady(true);
          }
        }
      });
    } catch (err: unknown) {
      if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
        return;
      }
      setIsCameraStarting(false);
      setIsCameraOpen(false);
      setCameraError(getCameraErrorMessage(err, language));
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!isVideoFrameReady(video)) return;
    const canvas = document.createElement('canvas');
    canvas.width = video!.videoWidth;
    canvas.height = video!.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video!, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const capturedFile = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        addValidatedPhotoFiles([capturedFile]);
        stopCameraStream();
        if (isMountedRef.current) {
          setIsCameraOpen(false);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleCloseCamera = () => {
    stopCameraStream();
    setIsCameraOpen(false);
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, 7));
    }
  };

  const handleBack = () => {
    setValidationError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleFinalSubmit = () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(5) || !validateStep(6)) return;

    const newRefCode = generateReferenceCode();
    const isStaffSession = !!(session?.isAuthenticated && (session.role === 'nadeem' || session.role === 'admin'));
    const isDemoMode = getClientConfig().mode === 'demo';
    const verifiedStaffUuid = isStaffSession && isCanonicalUuid(session?.user?.id) ? session!.user!.id.trim() : undefined;
    const assignedMatchmakerId = isStaffSession
      ? verifiedStaffUuid ?? (isDemoMode ? session?.user?.id : undefined)
      : undefined;
    const assignedMatchmakerName = isStaffSession ? session?.user?.displayName || undefined : undefined;

    const finalProfile: ProfileRecord = {
      id: newRefCode,
      referenceCode: newRefCode,
      fullName: formData.fullName?.trim() || '',
      displayName: formData.displayName?.trim() || formData.fullName?.trim() || '',
      gender: formData.gender as Gender,
      age: formData.age!,
      height: formData.height || "5'6\"",
      maritalStatus: formData.maritalStatus as MaritalStatus,
      religion: formData.religion?.trim() || '',
      aqeedah: formData.aqeedah?.trim() || '',
      caste: formData.caste?.trim() || '',
      subCaste: formData.subCaste?.trim() || undefined,
      educationLevel: formData.educationLevel || undefined,
      education: formData.education?.trim() || '',
      educationField: formData.educationField?.trim() || '',
      occupation: formData.occupation?.trim() || '',
      jobTitle: formData.occupation?.trim() || '',
      monthlyIncomePKR: formData.monthlyIncomePKR !== undefined ? formData.monthlyIncomePKR : 0,
      monthlyIncomeDisclosed: formData.monthlyIncomeDisclosed === true,
      hometown: formData.hometown?.trim() || '',
      currentCity: formData.currentCity?.trim() || '',
      residenceArea: formData.residenceArea?.trim() || '',
      photoUrl: formData.photoUrl || '',
      photoPermissionGranted: formData.photoPermissionGranted === true,
      representativeConsentCertified: true,
      fatherName: formData.fatherName?.trim() || undefined,
      fatherStatus: formData.fatherStatus,
      fatherOccupation: formData.fatherOccupation?.trim() || undefined,
      motherStatus: formData.motherStatus,
      motherOccupation: formData.motherOccupation?.trim() || undefined,
      siblings: formData.siblings || [],
      familyBackgroundNotes: formData.familyBackgroundNotes?.trim() || undefined,
      property: formData.properties && formData.properties.length > 0
        ? {
            ownership: formData.properties[0].ownership || 'owned',
            propertyType: formData.properties[0].propertyType || 'house',
            areaMarlas: formData.properties[0].areaMarlas || 0,
            approxValuePKR: formData.properties[0].approxValuePKR,
            city: formData.properties[0].city || formData.currentCity || '',
            locality: formData.properties[0].locality || formData.residenceArea || '',
            householdArrangement: formData.properties[0].householdArrangement || 'independent',
            homeSizeDescription: formData.properties[0].homeSizeDescription,
          }
        : undefined,
      properties: formData.properties && formData.properties.length > 0
        ? formData.properties.map((prop) => ({
            ownership: prop.ownership || 'owned',
            propertyType: prop.propertyType || 'house',
            areaMarlas: prop.areaMarlas || 0,
            approxValuePKR: prop.approxValuePKR,
            city: prop.city || formData.currentCity || '',
            locality: prop.locality || formData.residenceArea || '',
            householdArrangement: prop.householdArrangement || 'independent',
            homeSizeDescription: prop.homeSizeDescription,
          }))
        : undefined,
      preferences: formData.preferences || ({} as any),
      status: 'pending_review',
      source: isStaffSession ? (formData.source || 'walk_in') : 'direct_web',
      assignedMatchmakerId,
      assignedMatchmakerName,
      contactPerson: formData.contactPerson?.trim() || formData.fullName?.trim() || '',
      contactPhone: formData.contactPhone?.trim() || '',
      preferredContactMethod: formData.preferredContactMethod || 'whatsapp',
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
      internalNotes: isStaffSession
        ? formData.internalNotes?.trim() || 'New profile registered via intake workflow. Initial phone verification pending.'
        : undefined,
    };

    onSaveProfile(finalProfile, selectedPhotos.map((p) => p.file));
  };

  const stepsList = [
    { num: 1, title: language === 'ur' ? 'ذاتی کوائف' : 'Personal', icon: User },
    { num: 2, title: language === 'ur' ? 'تعلیم و ملازمت' : 'Career', icon: Briefcase },
    { num: 3, title: language === 'ur' ? 'خاندانی تفصیل' : 'Family', icon: Users },
    { num: 4, title: language === 'ur' ? 'جائیداد و مکان' : 'Property', icon: Home },
    { num: 5, title: language === 'ur' ? 'تصاویر و اجازت' : 'Consent', icon: Camera },
    { num: 6, title: language === 'ur' ? 'ترجیحات' : 'Preferences', icon: Heart },
    { num: 7, title: language === 'ur' ? 'جائزہ و تصدیق' : 'Review', icon: CheckCircle },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Wizard Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E2D8] pb-4">
        <div>
          <span className="text-xs uppercase tracking-widest text-[#B69A62] font-semibold">
            {language === 'ur' ? '۷ مراحل پر مشتمل رہنمائی' : '7-Step Guided Profile Workflow'}
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#182848]">
            {language === 'ur' ? 'نیا پروفائل شامل کریں' : 'Add New Profile'}
          </h2>
          <p className="text-xs text-[#68716D]">
            {language === 'ur'
              ? 'موبائل اور ڈیسک ٹاپ کے لیے مرحلہ وار آسان رجسٹریشن۔ لازمی فیلڈز مکمل کریں۔'
              : 'Designed for comfortable operation on mobile and desktop. Complete key steps and review.'}
          </p>
        </div>

        <button
          onClick={onCancel}
          className="self-start rounded-full border border-white/20 bg-white/10 hover:bg-white/20 backdrop-blur-md px-4 py-2 text-xs font-medium text-[#252E2C] transition-colors"
        >
          {t.btnCancel}
        </button>
      </div>

      {/* Progress Stepper Bar */}
      <div className="mb-8 overflow-x-auto pb-2">
        <div className="flex items-center min-w-[580px] justify-between">
          {stepsList.map((st, idx) => {
            const Icon = st.icon;
            const isCompleted = currentStep > st.num;
            const isActive = currentStep === st.num;
            return (
              <div key={st.num} className="flex items-center flex-1 last:flex-none">
                <button
                  type="button"
                  onClick={() => {
                    if (st.num < currentStep || validateStep(currentStep)) {
                      setCurrentStep(st.num);
                    }
                  }}
                  className={`flex flex-col items-center group focus:outline-none cursor-pointer`}
                >
                  <div
                    className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-2xl border text-sm font-semibold transition-all ${
                      isActive
                        ? 'border-[#182848] bg-[#182848] text-[#F7F3EA] shadow-md ring-4 ring-[#182848]/15 scale-105'
                        : isCompleted
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-[#182848]/15 bg-white/40 text-[#68716D]'
                    }`}
                  >
                    {isCompleted ? <CheckCircle className="w-5 h-5" /> : <Icon className="w-4 h-4 sm:w-5 sm:h-5" />}
                  </div>
                  <span
                    className={`mt-2 whitespace-nowrap transition-all duration-300 ${
                      isActive 
                        ? 'px-3.5 py-1.5 rounded-full bg-[#182848] text-[#F7F3EA] text-xs sm:text-sm font-semibold shadow-md border border-[#B69A62]/50 tracking-wide ring-2 ring-[#B69A62]/20' 
                        : isCompleted 
                        ? 'text-emerald-800 font-medium text-xs sm:text-sm px-1.5' 
                        : 'text-[#68716D] font-medium text-xs sm:text-sm px-1.5 opacity-80'
                    }`}
                  >
                    {st.title}
                  </span>
                </button>
                {idx < stepsList.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 mx-2 transition-colors ${
                      currentStep > st.num ? 'bg-emerald-500' : 'bg-[#E7E2D8]'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 flex items-center gap-3 animate-fadeIn">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Form Content Container — Dense Glass Panel for Maximum Readability */}
      <div className="glass-panel-dense p-6 sm:p-8 mb-8 shadow-xl border border-white/20">
        {/* STEP 1: Personal Information */}
        {currentStep === 1 && (
          <div className="space-y-5 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepPersonal}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {t.fullName} *
                </label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Fatima Tariq"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {t.displayName}
                </label>
                <input
                  type="text"
                  value={formData.displayName}
                  onChange={(e) => setFormData({ ...formData, displayName: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Dr. Fatima (Physician)"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.gender} *</label>
                <select
                  value={formData.gender || ''}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value as Gender })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none bg-white"
                >
                  <option value="">{language === 'ur' ? '-- جنس منتخب کریں --' : '-- Select Gender --'}</option>
                  <option value="female">{language === 'ur' ? 'خاتون (دلہن)' : 'Female (Bride)'}</option>
                  <option value="male">{language === 'ur' ? 'مرد (دولہا)' : 'Male (Groom)'}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {t.age} * <span className="text-xs font-normal text-[#68716D]">(18–100)</span>
                </label>
                <input
                  type="number"
                  min={18}
                  max={100}
                  value={formData.age !== undefined ? formData.age : ''}
                  onChange={(e) => {
                    if (e.target.value === '') {
                      setFormData({ ...formData, age: undefined });
                      return;
                    }
                    const parsed = Number(e.target.value);
                    setFormData({ ...formData, age: Math.min(100, parsed) });
                  }}
                  placeholder="e.g. 24"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.height} *</label>
                {(() => {
                  const heightParts = parseFixedHeightParts(formData.height);
                  const currentFeet = heightParts.feet;
                  const currentInches = heightParts.inches;
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label={language === 'ur' ? 'فٹ' : 'Height feet'}
                        value={currentFeet}
                        onChange={(e) => {
                          const ft = e.target.value ? Number(e.target.value) : '';
                          if (ft === '') {
                            setFormData({ ...formData, height: '' });
                          } else {
                            const inc = currentInches === '' ? 0 : currentInches;
                            setFormData({ ...formData, height: formatFixedHeight(ft, inc) });
                          }
                        }}
                        className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none bg-white"
                      >
                        <option value="">{language === 'ur' ? '-- فٹ --' : '-- Feet --'}</option>
                        {[4, 5, 6, 7].map((ft) => (
                          <option key={ft} value={ft}>{ft} ft</option>
                        ))}
                      </select>
                      <select
                        aria-label={language === 'ur' ? 'انچ' : 'Height inches'}
                        value={currentInches}
                        onChange={(e) => {
                          const inc = e.target.value !== '' ? Number(e.target.value) : '';
                          if (inc === '') {
                            setFormData({ ...formData, height: '' });
                          } else {
                            const ft = currentFeet === '' ? 5 : currentFeet;
                            setFormData({ ...formData, height: formatFixedHeight(ft, inc) });
                          }
                        }}
                        className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none bg-white"
                      >
                        <option value="">{language === 'ur' ? '-- انچ --' : '-- Inches --'}</option>
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((inc) => (
                          <option key={inc} value={inc}>{inc} in</option>
                        ))}
                      </select>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.maritalStatus} *</label>
                <select
                  value={formData.maritalStatus || ''}
                  onChange={(e) => setFormData({ ...formData, maritalStatus: e.target.value as MaritalStatus })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none bg-white"
                >
                  <option value="">{language === 'ur' ? '-- ازدواجی حیثیت منتخب کریں --' : '-- Select Marital Status --'}</option>
                  <option value="never_married">{language === 'ur' ? 'غیر شادی شدہ' : 'Never Married'}</option>
                  <option value="divorced">{language === 'ur' ? 'مطلقہ' : 'Divorced'}</option>
                  <option value="widowed">{language === 'ur' ? 'بیوہ / رنڈوا' : 'Widowed'}</option>
                  <option value="khula">{language === 'ur' ? 'خلع شدہ' : 'Khula'}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.caste} *</label>
                <input
                  type="text"
                  value={formData.caste}
                  onChange={(e) => setFormData({ ...formData, caste: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Sheikh / Rajput / Arain / Syed"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {language === 'ur' ? 'مذہب *' : 'Religion *'}
                </label>
                <select
                  value={formData.religion || ''}
                  onChange={(e) => setFormData({ ...formData, religion: e.target.value })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none bg-white"
                >
                  <option value="">{language === 'ur' ? '-- مذہب منتخب کریں --' : '-- Select Religion --'}</option>
                  <option value="Islam">{language === 'ur' ? 'اسلام (Islam)' : 'Islam'}</option>
                  <option value="Christianity">{language === 'ur' ? 'مسیحیت (Christianity)' : 'Christianity'}</option>
                  <option value="Hinduism">{language === 'ur' ? 'ہندو مت (Hinduism)' : 'Hinduism'}</option>
                  <option value="Sikhism">{language === 'ur' ? 'سکھ مت (Sikhism)' : 'Sikhism'}</option>
                  <option value="Other">{language === 'ur' ? 'دیگر' : 'Other'}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.aqeedah} *</label>
                <input
                  type="text"
                  value={formData.aqeedah}
                  onChange={(e) => setFormData({ ...formData, aqeedah: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Sunni / Hanafi"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {language === 'ur' ? 'آبائی شہر *' : 'Hometown *'}
                </label>
                <input
                  type="text"
                  value={formData.hometown}
                  onChange={(e) => setFormData({ ...formData, hometown: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Multan / Lahore"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.currentCity} *</label>
                <input
                  type="text"
                  value={formData.currentCity}
                  onChange={(e) => setFormData({ ...formData, currentCity: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Lahore / Islamabad"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.residenceArea} *</label>
                <input
                  type="text"
                  value={formData.residenceArea}
                  onChange={(e) => setFormData({ ...formData, residenceArea: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. DHA Phase 5 / Gulberg"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Education and Work */}
        {currentStep === 2 && (
          <div className="space-y-5 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepEducation}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.educationLevel} *</label>
                <select
                  value={formData.educationLevel || ''}
                  onChange={(e) => setFormData({ ...formData, educationLevel: e.target.value })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white focus:border-[#182848] focus:outline-none"
                >
                  <option value="">
                    {language === 'ur' ? 'تعلیمی سطح منتخب کریں...' : 'Select education level...'}
                  </option>
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {language === 'ur' ? opt.labelUr : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.education} *</label>
                <input
                  type="text"
                  value={formData.education}
                  onChange={(e) => setFormData({ ...formData, education: toTitleCaseInput(e.target.value) })}
                  placeholder={language === 'ur' ? 'مثلاً BS Computer Science، MBBS، MSc Physics، FSc' : 'e.g. BS Computer Science, MBBS, MSc Physics, FSc'}
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.educationField} *</label>
                <input
                  type="text"
                  value={formData.educationField}
                  onChange={(e) => setFormData({ ...formData, educationField: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Medicine / Software Engineering"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#182848] mb-1">{t.occupation} *</label>
                <input
                  type="text"
                  value={formData.occupation}
                  onChange={(e) => setFormData({ ...formData, occupation: toTitleCaseInput(e.target.value), jobTitle: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Physician / Senior Resident / Software Architect"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 space-y-3">
                <label className="block font-semibold text-[#182848]">
                  {t.monthlyIncome} (PKR) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={formData.monthlyIncomePKR !== undefined ? formData.monthlyIncomePKR : ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      monthlyIncomePKR: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                    })
                  }
                  placeholder="e.g. 250000"
                  className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, monthlyIncomeDisclosed: true })}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      formData.monthlyIncomeDisclosed === true
                        ? 'border-[#182848] bg-[#182848]/5 text-[#182848] font-semibold'
                        : 'border-[#E7E2D8] bg-white text-[#68716D]'
                    }`}
                  >
                    {language === 'ur'
                      ? 'پروفائل پر ماہانہ آمدنی ظاہر کریں'
                      : 'Disclose monthly income on profile'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, monthlyIncomeDisclosed: false })}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      formData.monthlyIncomeDisclosed !== true
                        ? 'border-[#182848] bg-[#182848]/5 text-[#182848] font-semibold'
                        : 'border-[#E7E2D8] bg-white text-[#68716D]'
                    }`}
                  >
                    {language === 'ur'
                      ? 'رازداری کے لیے خفیہ رکھیں (ظاہر نہ کریں)'
                      : 'Do not disclose (Withhold for privacy)'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Family Details & Sibling Records */}
        {currentStep === 3 && (
          <div className="space-y-6 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepFamily}
            </h3>

            {/* Parents */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm bg-white/30 backdrop-blur-md p-5 rounded-2xl border border-white/50">
              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.fatherStatus} *</label>
                <select
                  value={formData.fatherStatus || ''}
                  onChange={(e) => setFormData({ ...formData, fatherStatus: (e.target.value || undefined) as any })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-2.5 text-sm bg-white"
                >
                  <option value="">{language === 'ur' ? '-- حیثیت منتخب کریں --' : '-- Select Status --'}</option>
                  <option value="alive">{language === 'ur' ? 'حیات (Alive)' : 'Alive'}</option>
                  <option value="deceased">{language === 'ur' ? 'مرحوم (Deceased)' : 'Deceased'}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {t.fatherOccupation} * <span className="text-[11px] font-normal text-[#68716D]">({language === 'ur' ? 'مرحوم ہونے پر سابقہ پیشہ' : 'Required even if deceased'})</span>
                </label>
                <input
                  type="text"
                  value={formData.fatherOccupation || ''}
                  onChange={(e) => setFormData({ ...formData, fatherOccupation: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Chief Engineer (Retd)"
                  className="w-full rounded-xl border border-[#E7E2D8] p-2.5 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">{t.motherStatus} *</label>
                <select
                  value={formData.motherStatus || ''}
                  onChange={(e) => setFormData({ ...formData, motherStatus: (e.target.value || undefined) as any })}
                  className="w-full rounded-xl border border-[#E7E2D8] p-2.5 text-sm bg-white"
                >
                  <option value="">{language === 'ur' ? '-- حیثیت منتخب کریں --' : '-- Select Status --'}</option>
                  <option value="alive">{language === 'ur' ? 'حیات (Alive)' : 'Alive'}</option>
                  <option value="deceased">{language === 'ur' ? 'مرحومہ (Deceased)' : 'Deceased'}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {t.motherOccupation} * <span className="text-[11px] font-normal text-[#68716D]">({language === 'ur' ? 'مرحومہ ہونے پر سابقہ پیشہ' : 'Required even if deceased'})</span>
                </label>
                <input
                  type="text"
                  value={formData.motherOccupation || ''}
                  onChange={(e) => setFormData({ ...formData, motherOccupation: toTitleCaseInput(e.target.value) })}
                  placeholder="e.g. Homemaker / Educator"
                  className="w-full rounded-xl border border-[#E7E2D8] p-2.5 text-sm bg-white"
                />
              </div>
            </div>

            {/* Dynamic Sibling Records */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="font-semibold text-sm text-[#182848]">
                  {language === 'ur' ? 'بہن بھائیوں کے انفرادی ریکارڈز:' : 'Individual Sibling Detailed Records:'}
                </label>
                <button
                  type="button"
                  onClick={handleAddSibling}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#182848] px-3 py-1.5 text-xs font-medium text-[#F7F3EA] hover:bg-[#283848] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-[#B69A62]" />
                  <span>{t.addSibling}</span>
                </button>
              </div>

              <div className="space-y-3">
                {(formData.siblings || []).map((sib, index) => (
                  <div key={sib.id} className="rounded-2xl border border-white/20 bg-white/10 backdrop-blur-md p-4 text-xs space-y-3 shadow-sm">
                    <div className="flex items-center justify-between border-b border-[#E7E2D8] pb-2">
                      <span className="font-bold text-[#182848]">
                        {language === 'ur' ? `اندراج نمبر ${index + 1}` : `Sibling Entry #${index + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSibling(sib.id)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title={t.removeSibling}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[#68716D] mb-1">{t.relation} *</label>
                        <select
                          value={sib.relation}
                          onChange={(e) => handleUpdateSibling(sib.id, 'relation', e.target.value)}
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        >
                          <option value="brother">{language === 'ur' ? 'بھائی' : 'Brother'}</option>
                          <option value="sister">{language === 'ur' ? 'بہن' : 'Sister'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[#68716D] mb-1">{language === 'ur' ? 'نام *' : 'Name *'}</label>
                        <input
                          type="text"
                          value={sib.name || ''}
                          onChange={(e) => handleUpdateSibling(sib.id, 'name', toTitleCaseInput(e.target.value))}
                          placeholder="e.g. Hamza"
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[#68716D] mb-1">{language === 'ur' ? 'عمر (سال) *' : 'Age (Years) *'}</label>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={sib.age !== undefined ? sib.age : ''}
                          onChange={(e) =>
                            handleUpdateSibling(sib.id, 'age', e.target.value === '' ? undefined : Math.min(120, Math.max(0, Number(e.target.value))))
                          }
                          placeholder="e.g. 22"
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[#68716D] mb-1">{t.siblingMaritalStatus} *</label>
                        <select
                          value={sib.maritalStatus}
                          onChange={(e) => handleUpdateSibling(sib.id, 'maritalStatus', e.target.value)}
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        >
                          <option value="never_married">{language === 'ur' ? 'غیر شادی شدہ' : 'Single / Never Married'}</option>
                          <option value="married">{language === 'ur' ? 'شادی شدہ' : 'Married'}</option>
                          <option value="divorced">{language === 'ur' ? 'طلاق یافتہ' : 'Divorced'}</option>
                          <option value="widowed">{language === 'ur' ? 'بیوہ / رنڈوا' : 'Widowed'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[#68716D] mb-1">{t.siblingOccupation} *</label>
                        <input
                          type="text"
                          value={sib.occupation || ''}
                          onChange={(e) => handleUpdateSibling(sib.id, 'occupation', toTitleCaseInput(e.target.value))}
                          placeholder="e.g. Software Architect"
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[#68716D] mb-1">
                          {t.marriageDetails} <span className="text-[10px]">({language === 'ur' ? 'اختیاری' : 'Optional'})</span>
                        </label>
                        <input
                          type="text"
                          value={sib.marriageDetails || ''}
                          onChange={(e) => handleUpdateSibling(sib.id, 'marriageDetails', e.target.value)}
                          placeholder="e.g. Married in Lahore"
                          className="w-full rounded-xl border border-[#E7E2D8] p-2 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#182848] mb-1">{t.familyBackground}</label>
              <textarea
                value={formData.familyBackgroundNotes}
                onChange={(e) => setFormData({ ...formData, familyBackgroundNotes: e.target.value })}
                rows={3}
                placeholder="Mention ancestral hometown, lineage standing, values..."
                className="w-full rounded-xl border border-[#E7E2D8] p-3 text-xs focus:border-[#182848] focus:outline-none"
              />
            </div>

            {/* Contact Person & Phone — hidden for external matchmakers to prevent direct bypass contact */}
            {isExternalPartner ? (
              <div className="rounded-2xl border border-[#B69A62]/40 bg-[#F7F3EA] p-4 text-xs text-[#182848]">
                {language === 'ur'
                  ? 'شفافیت اور دیانتداری کے لیے امیدوار/سرپرست کا نام اور فون نمبر یہاں نہیں لیا جاتا۔ راؤ ندیم اقبال براہِ راست آپ کے ذریعے رابطہ کریں گے۔'
                  : 'For honesty and transparency, candidate/guardian contact details are not collected from external matchmakers. Rao Nadeem Iqbal will coordinate exclusively through you.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-white/40 p-4 rounded-2xl border border-[#E7E2D8]">
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {language === 'ur' ? 'رابطہ کار / سرپرست کا نام *' : 'Contact Person / Guardian Name *'}
                  </label>
                  <input
                    type="text"
                    value={formData.contactPerson || ''}
                    onChange={(e) => setFormData({ ...formData, contactPerson: toTitleCaseInput(e.target.value) })}
                    placeholder="e.g. Tariq Mahmood (Father)"
                    className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white focus:border-[#182848] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {language === 'ur' ? 'رابطہ فون / واٹس ایپ نمبر *' : 'Contact Phone / WhatsApp *'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={formData.contactPhone || ''}
                    onChange={(e) => {
                      let cleaned = e.target.value.replace(/[^0-9+ ]/g, '');
                      const hasLeadingPlus = cleaned.startsWith('+');
                      cleaned = cleaned.replace(/\+/g, '');
                      if (hasLeadingPlus) cleaned = `+${cleaned}`;
                      const firstSpace = cleaned.indexOf(' ');
                      if (firstSpace !== -1) {
                        cleaned = cleaned.slice(0, firstSpace + 1) + cleaned.slice(firstSpace + 1).replace(/ /g, '');
                      }
                      setFormData({ ...formData, contactPhone: cleaned });
                    }}
                    placeholder="+92 300 1234567"
                    className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white focus:border-[#182848] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: Property and Household (Optional per P1-08/P1-09) */}
        {currentStep === 4 && (
          <div className="space-y-5 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepProperty}
            </h3>

            <div className="bg-white/60 border border-[#E7E2D8] rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="font-semibold text-sm text-[#182848]">
                  {language === 'ur' ? 'جائیداد اور رہائش کی تفصیلات شامل کریں' : 'Record Real Estate Holdings'}
                </p>
                <p className="text-xs text-[#68716D]">
                  {language === 'ur'
                    ? 'اختیاری: اگر امیدوار کے پاس ایک یا زائد جائیداد کی تفصیلات دستیاب ہیں تو فعال کریں۔'
                    : 'Optional: Enable to record one or more real estate holdings; leave unchecked if not disclosed.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={(formData.properties || []).length > 0}
                onChange={(e) => {
                  if (e.target.checked) {
                    const initialProp: PropertyDetails = {
                      ownership: 'owned',
                      propertyType: 'house',
                      areaMarlas: 0,
                      city: formData.currentCity || '',
                      locality: formData.residenceArea || '',
                      householdArrangement: 'independent',
                    };
                    setFormData({
                      ...formData,
                      property: initialProp,
                      properties: [initialProp],
                    });
                  } else {
                    setFormData({
                      ...formData,
                      property: undefined,
                      properties: [],
                    });
                  }
                }}
                className="w-5 h-5 rounded border-gray-300 text-[#182848] focus:ring-[#182848] cursor-pointer"
              />
            </div>

            {(formData.properties || []).length > 0 ? (
              <div className="space-y-5 animate-fadeIn">
                {(formData.properties || []).map((prop, propIdx) => {
                  const propLandCalc = convertMarlaToKanal(prop.areaMarlas || 0);
                  const updatePropAt = (patch: Partial<PropertyDetails>) => {
                    const nextList = (formData.properties || []).map((item, idx) =>
                      idx === propIdx ? { ...item, ...patch } : item
                    );
                    setFormData({
                      ...formData,
                      properties: nextList,
                      property: nextList[0],
                    });
                  };
                  return (
                    <div key={propIdx} className="rounded-2xl border border-[#E7E2D8] bg-white/50 p-5 space-y-4">
                      <div className="flex items-center justify-between border-b border-[#E7E2D8] pb-2">
                        <span className="font-bold text-sm text-[#182848]">
                          {language === 'ur' ? `جائیداد نمبر ${propIdx + 1}` : `Property #${propIdx + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextList = (formData.properties || []).filter((_, idx) => idx !== propIdx);
                            setFormData({
                              ...formData,
                              properties: nextList,
                              property: nextList[0],
                            });
                          }}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{language === 'ur' ? 'حذف کریں' : 'Remove'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                        <div>
                          <label className="block font-semibold text-[#182848] mb-1">{t.propertyOwnership}</label>
                          <select
                            value={prop.ownership}
                            onChange={(e) => updatePropAt({ ownership: e.target.value as any })}
                            className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white"
                          >
                            <option value="owned">Owned</option>
                            <option value="family_owned">Family Owned Estate</option>
                            <option value="rented">Rented</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-semibold text-[#182848] mb-1">{t.propertyType}</label>
                          <select
                            value={prop.propertyType}
                            onChange={(e) => updatePropAt({ propertyType: e.target.value as any })}
                            className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white"
                          >
                            <option value="house">House / Villa</option>
                            <option value="apartment">Apartment</option>
                            <option value="plot">Plot / Farmhouse</option>
                            <option value="agricultural">Agricultural Land</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2 bg-[#182848]/5 border border-[#182848]/20 rounded-2xl p-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block font-semibold text-[#182848] mb-1">
                                {t.landAreaMarla} (e.g. 25 Marla)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={prop.areaMarlas || 0}
                                onChange={(e) => updatePropAt({ areaMarlas: Math.max(0, Number(e.target.value)) })}
                                className="w-full rounded-xl border border-[#E7E2D8] p-2.5 text-sm bg-white focus:border-[#182848] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block font-semibold text-[#B69A62] mb-1">
                                {t.landAreaKanalEquiv} (Automatic Conversion)
                              </label>
                              <div className="rounded-xl border border-[#B69A62]/30 bg-white p-2.5 text-sm font-semibold text-[#182848]">
                                {language === 'ur' ? propLandCalc.formattedUrdu : propLandCalc.formattedEn}
                                <span className="block text-[10px] text-[#68716D] font-normal">
                                  Convention: 20 Marla = 1 Kanal ({propLandCalc.sqFtEquivalent.toLocaleString()} sq ft)
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block font-semibold text-[#182848] mb-1">{t.approxValue} (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={prop.approxValuePKR || ''}
                            onChange={(e) =>
                              updatePropAt({
                                approxValuePKR: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                              })
                            }
                            placeholder="e.g. 85000000"
                            className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm focus:border-[#182848] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-[#182848] mb-1">{t.householdType}</label>
                          <select
                            value={prop.householdArrangement}
                            onChange={(e) => updatePropAt({ householdArrangement: e.target.value as any })}
                            className="w-full rounded-xl border border-[#E7E2D8] p-3 text-sm bg-white"
                          >
                            <option value="independent">Independent Family Residence</option>
                            <option value="joint_family">Joint Family System</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    const nextProp: PropertyDetails = {
                      ownership: 'owned',
                      propertyType: 'house',
                      areaMarlas: 0,
                      city: formData.currentCity || '',
                      locality: formData.residenceArea || '',
                      householdArrangement: 'independent',
                    };
                    const nextList = [...(formData.properties || []), nextProp];
                    setFormData({
                      ...formData,
                      properties: nextList,
                      property: nextList[0],
                    });
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#182848] px-4 py-2.5 text-xs font-semibold text-[#F7F3EA] hover:bg-[#283848] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#B69A62]" />
                  <span>{language === 'ur' ? 'مزید جائیداد شامل کریں' : 'Add Another Property'}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#E7E2D8] p-8 text-center text-[#68716D] text-xs">
                {language === 'ur'
                  ? 'کوئی جائیداد درج نہیں کی گئی (اختیاری)۔ جائیداد شامل کرنے کے لیے اوپر دیا گیا باکس منتخب کریں۔'
                  : 'No real estate holdings recorded for this profile. Check the box above to add details.'}
              </div>
            )}
          </div>
        )}

        {/* STEP 5: Photographs and Consent */}
        {currentStep === 5 && (
          <div className="space-y-5 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepPhotos}
            </h3>

            <div className="rounded-2xl border border-[#B69A62]/40 bg-white/10 backdrop-blur-md p-5 text-xs text-[#252E2C] space-y-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#B69A62] shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-[#182848]">{t.customerPrivacyCenter}</h4>
                  <p className="text-[#68716D] leading-relaxed">
                    {t.photoPrivacyNotice}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-3 p-3 bg-white/10 backdrop-blur-md rounded-xl border border-white/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.photoPermissionGranted}
                  onChange={(e) => setFormData({ ...formData, photoPermissionGranted: e.target.checked })}
                  className="rounded border-[#B69A62] text-[#182848] h-4 w-4"
                />
                <span className="font-medium text-[#182848]">
                  {language === 'ur'
                    ? 'تصویر شیئر کرنے کی اجازت ہے (صرف ندیم صاحب کی تصدیق اور باہمی رضامندی کے بعد)'
                    : 'Authorize photo sharing exclusively upon mutual interest and matchmaker verification'}
                </span>
              </label>

              <label className="flex items-center gap-3 p-3 bg-white/10 backdrop-blur-md rounded-xl border border-white/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.representativeConsentCertified ?? false}
                  onChange={(e) => setFormData({ ...formData, representativeConsentCertified: e.target.checked })}
                  className="rounded border-[#B69A62] text-[#182848] h-4 w-4"
                />
                <span className="font-medium text-[#182848]">
                  {language === 'ur'
                    ? 'امیدوار / سرپرست کی باضابطہ قانونی رضامندی کی تصدیق کی جاتی ہے (OPEN-004)'
                    : 'I certify that candidate/guardian legal consent is verified for intake (OPEN-004)'}
                </span>
              </label>

              <div className="space-y-3">
                <label className="block font-semibold text-[#182848]">
                  {language === 'ur'
                    ? 'امیدوار کی تصاویر منتخب کریں (متعدد تصاویر ممکن ہیں — JPEG, PNG, WEBP، زیادہ سے زیادہ 5 MB)'
                    : 'Candidate Photographs (Multiple allowed — JPEG, PNG, or WEBP, max 5 MB each)'}
                </label>

                <input
                  ref={devicePhotoInputRef}
                  type="file"
                  multiple
                  accept={ALLOWED_MIME_TYPES.join(',')}
                  className="hidden"
                  onChange={(e) => {
                    addValidatedPhotoFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={cameraPhotoInputRef}
                  type="file"
                  accept={ALLOWED_MIME_TYPES.join(',')}
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addValidatedPhotoFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => devicePhotoInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-[#182848]/25 bg-white hover:bg-[#F7F3EA] px-4 py-2.5 text-xs font-semibold text-[#182848] transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-[#B69A62]" />
                    <span>{language === 'ur' ? 'ڈیوائس سے تصاویر منتخب کریں' : 'Select Images from Device'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isCameraStarting}
                    onClick={() => startLiveCamera('environment')}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-[#182848]/25 bg-white hover:bg-[#F7F3EA] px-4 py-2.5 text-xs font-semibold text-[#182848] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Camera className="w-4 h-4 text-[#B69A62]" />
                    <span>
                      {isCameraStarting
                        ? (language === 'ur' ? 'کیمرہ کھل رہا ہے...' : 'Opening Camera...')
                        : (language === 'ur' ? 'کیمرہ کھولیں اور تصویر کھینچیں' : 'Open Camera & Capture')}
                    </span>
                  </button>
                </div>

                {cameraError && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                    <p>{cameraError}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => devicePhotoInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-[#182848] text-white font-semibold cursor-pointer"
                      >
                        {language === 'ur' ? 'ڈیوائس سے تصاویر منتخب کریں' : 'Choose from Device'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startLiveCamera(cameraFacingMode)}
                        className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white text-amber-950 font-semibold cursor-pointer"
                      >
                        {language === 'ur' ? 'دوبارہ کوشش کریں' : 'Retry Camera'}
                      </button>
                    </div>
                  </div>
                )}

                {isCameraOpen && (
                  <div className="rounded-2xl border-2 border-[#182848] bg-slate-950 p-4 space-y-3 text-white">
                    <div className="relative overflow-hidden rounded-xl bg-black aspect-video max-h-72 flex items-center justify-center">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        onLoadedMetadata={() => {
                          if (isVideoFrameReady(videoRef.current)) setIsCameraReady(true);
                        }}
                        onCanPlay={() => {
                          if (isVideoFrameReady(videoRef.current)) setIsCameraReady(true);
                        }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => startLiveCamera(cameraFacingMode === 'environment' ? 'user' : 'environment')}
                        className="min-h-[44px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                      >
                        {language === 'ur' ? 'کیمرہ تبدیل کریں' : 'Switch Camera'}
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCloseCamera}
                          className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                        >
                          {language === 'ur' ? 'بند کریں' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={!isCameraReady}
                          onClick={handleCaptureCameraFrame}
                          className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#B69A62] hover:bg-[#a38750] text-[#182848] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Camera className="w-4 h-4" />
                          <span>{language === 'ur' ? 'تصویر کھینچیں' : 'Click & Use Image'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {selectedPhotos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedPhotos.map((photoItem, idx) => (
                      <div
                        key={photoItem.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={photoItem.previewUrl}
                            alt={`${language === 'ur' ? 'تصویر' : 'Photo'} ${idx + 1}`}
                            className="h-14 w-14 rounded-lg object-cover border border-emerald-300 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#182848] truncate">
                              {idx === 0 ? (language === 'ur' ? 'بنیادی: ' : 'Primary: ') : ''}
                              {photoItem.file.name}
                            </p>
                            <p className="text-[11px] text-[#68716D]">
                              {photoItem.file.type} • {(photoItem.file.size / 1024).toFixed(1)} KB
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(photoItem.id)}
                          className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{language === 'ur' ? 'ہٹائیں' : 'Remove'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: Marriage Preferences with Runtime Classification */}
        {currentStep === 6 && (
          <div className="space-y-6 animate-fadeIn">
            <div className="border-b border-[#E7E2D8] pb-2">
              <h3 className="font-serif text-xl font-bold text-[#182848]">
                {t.stepPreferences}
              </h3>
              <p className="text-xs text-[#68716D]">
                {language === 'ur'
                  ? 'ہر معیار کو لازمی (Mandatory)، ترجیحی (Preferred)، یا قابلِ قبول (Acceptable Range) کے طور پر منتخب کریں۔'
                  : 'Classify each partner requirement at runtime: Mandatory, Preferred, or Acceptable Range.'}
              </p>
            </div>

            <div className="space-y-4 text-xs">
              {[
                { key: 'age', labelEn: 'Age Preference (Years)', labelUr: 'عمر کی ترجیح (سال)' },
                { key: 'religion', labelEn: 'Religion Preference', labelUr: 'مذہب کی ترجیح' },
                { key: 'aqeedah', labelEn: 'Aqeedah / Sect Preference', labelUr: 'مسلک و عقیدہ' },
                { key: 'education', labelEn: 'Minimum Education', labelUr: 'کم از کم تعلیم' },
                { key: 'caste', labelEn: 'Caste / Biradari Standing', labelUr: 'قوم و برادری' },
                { key: 'height', labelEn: 'Minimum Height (Fixed Feet / Inches)', labelUr: 'قد کی شرط (فٹ / انچ)' },
                { key: 'city', labelEn: 'Preferred City & Relocation', labelUr: 'پسندیدہ شہر و رہائش' },
                { key: 'workAfterMarriage', labelEn: 'Work After Marriage', labelUr: 'شادی کے بعد ملازمت' },
              ].map(({ key, labelEn, labelUr }) => {
                const currentClassification =
                  formData.preferences?.criteriaClassifications?.[key] || 'preferred';
                const prefs = formData.preferences!;
                const updatePrefs = (patch: Partial<typeof prefs>) =>
                  setFormData({ ...formData, preferences: { ...prefs, ...patch } });
                const prefHeight = parseFixedHeightParts(prefs.heightMin);

                return (
                  <div
                    key={key}
                    className="flex flex-col gap-3 p-4 rounded-2xl border border-[#E7E2D8] bg-white/60 backdrop-blur-md"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#182848]">
                        {language === 'ur' ? labelUr : labelEn}
                      </span>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(['mandatory', 'preferred', 'acceptable_range', 'unknown'] as const).map((imp) => (
                          <button
                            key={imp}
                            type="button"
                            onClick={() => handleUpdateClassification(key, imp)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                              currentClassification === imp
                                ? imp === 'mandatory'
                                  ? 'bg-rose-700 text-white font-bold'
                                  : imp === 'preferred'
                                  ? 'bg-[#182848] text-white font-bold'
                                  : 'bg-[#B69A62] text-white font-bold'
                                : 'bg-[#F7F3EA] text-[#68716D] hover:text-[#252E2C]'
                            }`}
                          >
                            {imp === 'mandatory'
                              ? (language === 'ur' ? 'لازمی' : 'Mandatory')
                              : imp === 'preferred'
                              ? (language === 'ur' ? 'ترجیحی' : 'Preferred')
                              : imp === 'acceptable_range'
                              ? (language === 'ur' ? 'قابلِ قبول' : 'Range')
                              : (language === 'ur' ? 'معلوم نہیں' : 'Unknown')}
                          </button>
                        ))}
                      </div>
                    </div>

                    {key === 'age' && (
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={18}
                          max={100}
                          value={prefs.ageMin || ''}
                          onChange={(e) => {
                            if (e.target.value === '') {
                              updatePrefs({ ageMin: 0 });
                              return;
                            }
                            updatePrefs({ ageMin: Math.min(100, Number(e.target.value)) });
                          }}
                          placeholder={language === 'ur' ? 'کم از کم عمر (مثلاً 22)' : 'Min Age (e.g. 22)'}
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        />
                        <input
                          type="number"
                          min={18}
                          max={100}
                          value={prefs.ageMax || ''}
                          onChange={(e) => {
                            if (e.target.value === '') {
                              updatePrefs({ ageMax: 0 });
                              return;
                            }
                            updatePrefs({ ageMax: Math.min(100, Number(e.target.value)) });
                          }}
                          placeholder={language === 'ur' ? 'زیادہ سے زیادہ عمر (مثلاً 32)' : 'Max Age (e.g. 32)'}
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        />
                      </div>
                    )}

                    {key === 'religion' && (
                      <select
                        value={prefs.religion || ''}
                        onChange={(e) => updatePrefs({ religion: e.target.value })}
                        className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                      >
                        <option value="">{language === 'ur' ? '-- کوئی بھی / منتخب کریں --' : '-- Any / Select Religion --'}</option>
                        <option value="Islam">Islam</option>
                        <option value="Christianity">Christianity</option>
                        <option value="Hinduism">Hinduism</option>
                        <option value="Sikhism">Sikhism</option>
                        <option value="Other">Other</option>
                      </select>
                    )}

                    {key === 'aqeedah' && (
                      <input
                        type="text"
                        value={prefs.aqeedah || ''}
                        onChange={(e) => updatePrefs({ aqeedah: toTitleCaseInput(e.target.value) })}
                        placeholder="e.g. Sunni / Hanafi / Ahl-e-Hadith / Shia"
                        className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                      />
                    )}

                    {key === 'education' && (
                      <input
                        type="text"
                        value={prefs.educationMin || ''}
                        onChange={(e) => updatePrefs({ educationMin: toTitleCaseInput(e.target.value) })}
                        placeholder="e.g. Bachelors / Masters / MBBS"
                        className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                      />
                    )}

                    {key === 'caste' && (
                      <input
                        type="text"
                        value={prefs.caste || ''}
                        onChange={(e) => updatePrefs({ caste: toTitleCaseInput(e.target.value) })}
                        placeholder="e.g. Any / Syed / Arain / Rajput"
                        className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                      />
                    )}

                    {key === 'height' && (
                      <div className="grid grid-cols-2 gap-3">
                        <select
                          value={prefHeight.feet}
                          onChange={(e) => {
                            const ft = e.target.value ? Number(e.target.value) : '';
                            updatePrefs({
                              heightMin: ft === '' ? '' : formatFixedHeight(ft, prefHeight.inches === '' ? 0 : prefHeight.inches),
                            });
                          }}
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        >
                          <option value="">{language === 'ur' ? '-- فٹ --' : '-- Min Feet --'}</option>
                          {[4, 5, 6, 7].map((ft) => (
                            <option key={ft} value={ft}>{ft} ft</option>
                          ))}
                        </select>
                        <select
                          value={prefHeight.inches}
                          onChange={(e) => {
                            const inc = e.target.value !== '' ? Number(e.target.value) : '';
                            updatePrefs({
                              heightMin: inc === '' ? '' : formatFixedHeight(prefHeight.feet === '' ? 5 : prefHeight.feet, inc),
                            });
                          }}
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        >
                          <option value="">{language === 'ur' ? '-- انچ --' : '-- Min Inches --'}</option>
                          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((inc) => (
                            <option key={inc} value={inc}>{inc} in</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {key === 'city' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={prefCitiesText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setPrefCitiesText(raw);
                            updatePrefs({
                              cityPreferences: raw
                                .split(',')
                                .map((c) => toTitleCaseInput(c.trim()))
                                .filter(Boolean),
                            });
                          }}
                          placeholder="e.g. Lahore, Islamabad, Karachi"
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        />
                        <select
                          value={prefs.relocationPreference || 'willing_to_relocate'}
                          onChange={(e) => updatePrefs({ relocationPreference: e.target.value as any })}
                          className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                        >
                          <option value="willing_to_relocate">{language === 'ur' ? 'منتقلی پر رضامند' : 'Willing to Relocate'}</option>
                          <option value="same_city_only">{language === 'ur' ? 'صرف اسی شہر میں' : 'Same City Only'}</option>
                          <option value="abroad_preferred">{language === 'ur' ? 'بیرونِ ملک ترجیحی' : 'Abroad Preferred'}</option>
                        </select>
                      </div>
                    )}

                    {key === 'workAfterMarriage' && (
                      <select
                        value={prefs.workAfterMarriagePreference || 'optional'}
                        onChange={(e) => updatePrefs({ workAfterMarriagePreference: e.target.value as any })}
                        className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white text-xs"
                      >
                        <option value="optional">{language === 'ur' ? 'اختیاری (Optional)' : 'Optional / Mutual Decision'}</option>
                        <option value="yes">{language === 'ur' ? 'ہاں (اجازت / حوصلہ افزائی)' : 'Yes (Permitted / Encouraged)'}</option>
                        <option value="no">{language === 'ur' ? 'نہیں (گھریلو ترجیح)' : 'No (Homemaker Preferred)'}</option>
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 7: Review & Final Save */}
        {currentStep === 7 && (
          <div className="space-y-6 animate-fadeIn">
            <h3 className="font-serif text-xl font-bold text-[#182848] border-b border-[#E7E2D8] pb-2">
              {t.stepReview}
            </h3>

            <div className="rounded-2xl border border-white/20 bg-white/10 backdrop-blur-md p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="text-[#68716D] block">Candidate:</span>
                  <span className="font-bold text-sm text-[#182848]">{formData.fullName} ({formData.age} yrs)</span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Education & Career:</span>
                  <span className="font-bold text-sm text-[#182848]">
                    {formData.educationLevel ? `${getEducationLevelLabel(formData.educationLevel, language)} — ` : ''}
                    {formData.education} • {formData.occupation}
                  </span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Caste & Location:</span>
                  <span className="font-bold text-sm text-[#182848]">{formData.caste} • {formData.currentCity}</span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Property:</span>
                  <span className="font-bold text-sm text-[#182848]">
                    {formData.properties && formData.properties.length > 0
                      ? `${formData.properties.length} property(ies) (${landCalc.formattedEn})`
                      : 'None recorded'}
                  </span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Monthly Income & Privacy:</span>
                  <span className="font-bold text-sm text-[#182848]">
                    PKR {(formData.monthlyIncomePKR ?? 0).toLocaleString()} ({formData.monthlyIncomeDisclosed ? 'Disclosed' : 'Withheld'})
                  </span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Siblings:</span>
                  <span className="font-bold text-sm text-[#182848]">
                    {formData.siblings?.length} records entered
                  </span>
                </div>
                <div>
                  <span className="text-[#68716D] block">Photo Privacy:</span>
                  <span className="font-bold text-sm text-emerald-700">
                    {formData.photoPermissionGranted ? 'Consent Granted for Matchmaker' : 'Withheld'}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                {language === 'ur'
                  ? 'تمام کوائف محفوظ کرنے کے لیے تیار ہیں۔ رجسٹریشن کے بعد یہ پروفائل بیورو ڈائریکٹری میں شامل ہو جائے گا۔'
                  : 'Ready to register. Profile will be instantly available in Nadeem’s Matchmaker Directory for matchmaking comparisons.'}
              </span>
            </div>
          </div>
        )}

        {/* Wizard Controls */}
        <div className="mt-8 pt-4 border-t border-[#E7E2D8] flex items-center justify-between">
          <button
            type="button"
            disabled={currentStep === 1}
            onClick={handleBack}
            className={`inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-medium transition-colors ${
              currentStep === 1 ? 'opacity-40 cursor-not-allowed text-[#68716D]' : 'bg-white/10 hover:bg-white/20 backdrop-blur-md text-[#252E2C] hover:border-[#182848]'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.btnPrevious}</span>
          </button>

          {currentStep < 7 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#182848] px-6 py-2.5 text-xs font-semibold text-[#F7F3EA] shadow-md hover:bg-[#283848] transition-all transform active:scale-95"
            >
              <span>{t.btnNext}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinalSubmit}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-7 py-3 text-xs font-bold text-white shadow-lg hover:bg-emerald-800 transition-all transform active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>{t.btnSave}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
