import type { ProfileRecord } from '../types';

export interface EducationLevelOption {
  value: string;
  labelEn: string;
  labelUr: string;
  isced?: string;
  keywords: string[];
}

/**
 * Standardized education levels combining Pakistan (IBCC / HEC) and
 * international (UNESCO ISCED 2011) classifications.
 */
export const EDUCATION_LEVEL_OPTIONS: EducationLevelOption[] = [
  {
    value: 'no_formal',
    labelEn: 'No Formal Education / Informal',
    labelUr: 'بغیر رسمی تعلیم',
    isced: 'ISCED 0',
    keywords: ['no formal', 'informal', 'none', 'uneducated', 'literate'],
  },
  {
    value: 'primary',
    labelEn: 'Primary (Grades 1–5)',
    labelUr: 'پرائمری (جماعت ۱ تا ۵)',
    isced: 'ISCED 1',
    keywords: ['primary', 'grade 5', 'class 5'],
  },
  {
    value: 'middle',
    labelEn: 'Middle (Grades 6–8)',
    labelUr: 'مڈل (جماعت ۶ تا ۸)',
    isced: 'ISCED 2',
    keywords: ['middle', 'grade 8', 'class 8'],
  },
  {
    value: 'secondary',
    labelEn: 'Secondary / Matric / SSC / O-Level / GCSE',
    labelUr: 'میٹرک / سیکنڈری / او لیول',
    isced: 'ISCED 2',
    keywords: ['matric', 'ssc', 'secondary', 'o-level', 'o level', 'olevel', 'gcse', 'igcse', '10th', 'grade 10'],
  },
  {
    value: 'intermediate',
    labelEn: 'Intermediate / HSSC / FSc / FA / ICS / A-Level / High School',
    labelUr: 'انٹرمیڈیٹ / ایف ایس سی / اے لیول / ہائی اسکول',
    isced: 'ISCED 3',
    keywords: ['inter', 'intermediate', 'hssc', 'fsc', 'f.sc', 'fa ', 'f.a', 'ics', 'icom', 'i.com', 'a-level', 'a level', 'alevel', 'high school', '12th', 'grade 12'],
  },
  {
    value: 'diploma_vocational',
    labelEn: 'Diploma / DAE / Vocational / Technical Certificate',
    labelUr: 'ڈپلومہ / ڈی اے ای / ٹیکنیکل سرٹیفکیٹ',
    isced: 'ISCED 4',
    keywords: ['diploma', 'dae', 'vocational', 'polytechnic', 'technical', 'certificate'],
  },
  {
    value: 'associate',
    labelEn: 'Associate Degree / ADA / ADS / ADC (2-Year)',
    labelUr: 'ایسوسی ایٹ ڈگری (۲ سالہ)',
    isced: 'ISCED 5',
    keywords: ['associate', 'ada', 'ads', 'adc'],
  },
  {
    value: 'bachelors',
    labelEn: "Bachelor's / BS / BA / BSc / BBA / BE / LLB",
    labelUr: 'بیچلرز / بی ایس / گریجویشن (بی اے، بی ایس سی، بی بی اے)',
    isced: 'ISCED 6',
    keywords: ['bachelor', 'bs ', 'bs-', 'b.s', 'bsc', 'b.sc', 'b.a', 'ba ', 'bba', 'b.com', 'bcom', 'b.ed', 'bed', 'b.e', 'be ', 'llb', 'll.b', 'undergraduate', 'honours', 'hons', '14 year', '16 year'],
  },
  {
    value: 'masters',
    labelEn: "Master's / MS / MA / MSc / MBA / MPhil",
    labelUr: 'ماسٹرز / ایم ایس / ایم اے / ایم بی اے / ایم فل',
    isced: 'ISCED 7',
    keywords: ['master', 'ms ', 'ms-', 'm.s', 'msc', 'm.sc', 'm.a', 'ma ', 'mba', 'm.com', 'mcom', 'm.ed', 'med', 'mphil', 'm.phil', 'llm', 'll.m', 'postgraduate', 'post graduate', '18 year'],
  },
  {
    value: 'professional_doctorate',
    labelEn: 'Professional Degree / MBBS / BDS / Pharm-D / DVM / CA / ACCA',
    labelUr: 'پروفیشنل ڈگری (ایم بی بی ایس، بی ڈی ایس، سی اے، اے سی سی اے)',
    isced: 'ISCED 6–7',
    keywords: ['mbbs', 'bds', 'pharm-d', 'pharmd', 'dvm', 'dpt', 'fcps', 'mcps', 'md ', 'frcs', 'ca ', 'chartered accountant', 'acca', 'icma', 'cfa', 'cma', 'usmle', 'doctor of medicine'],
  },
  {
    value: 'doctorate',
    labelEn: 'PhD / Doctorate / Post-Doctorate',
    labelUr: 'پی ایچ ڈی / ڈاکٹریٹ / پوسٹ ڈاکٹریٹ',
    isced: 'ISCED 8',
    keywords: ['phd', 'ph.d', 'doctorate', 'post-doc', 'postdoc', 'd.phil', 'dphil'],
  },
  {
    value: 'islamic_dars_e_nizami',
    labelEn: 'Islamic Studies / Dars-e-Nizami / Aalim / Hafiz',
    labelUr: 'دینی تعلیم / درسِ نظامی / عالم / حافظ',
    keywords: ['dars-e-nizami', 'dars e nizami', 'aalim', 'alim', 'hafiz', 'qari', 'mufti', 'fazil', 'madrasa', 'islamic studies', 'shahadat'],
  },
];

export function getEducationLevelLabel(value: string, language: 'en' | 'ur'): string {
  const option = EDUCATION_LEVEL_OPTIONS.find((opt) => opt.value === value);
  if (!option) return value;
  return language === 'ur' ? option.labelUr : option.labelEn;
}

/**
 * Matches a profile against a selected education level filter value.
 * Prefers explicit `profile.educationLevel` when present, and falls back to
 * keyword matching on `profile.education` / `profile.educationField` for
 * legacy profiles created before the dedicated level selector existed.
 */
export function matchesEducationLevelFilter(
  profile: Pick<ProfileRecord, 'educationLevel' | 'education' | 'educationField'>,
  selectedLevel: string
): boolean {
  if (!selectedLevel || selectedLevel === 'all') return true;

  if (profile.educationLevel) {
    return profile.educationLevel === selectedLevel;
  }

  const option = EDUCATION_LEVEL_OPTIONS.find((opt) => opt.value === selectedLevel);
  if (!option) {
    return (profile.education || '').toLowerCase().includes(selectedLevel.toLowerCase());
  }

  const haystack = ` ${profile.education || ''} ${profile.educationField || ''} `.toLowerCase();
  return option.keywords.some((kw) => haystack.includes(kw));
}
