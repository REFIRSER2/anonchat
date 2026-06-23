/**
 * Convert ISO 3166-1 alpha-2 country code to flag emoji.
 * Uses regional indicator symbols to create flag emoji.
 */
export function countryCodeToFlag(countryCode: string): string {
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

/** Common country names in Korean */
export const COUNTRY_NAMES: Record<string, string> = {
  KR: '대한민국',
  US: '미국',
  JP: '일본',
  CN: '중국',
  GB: '영국',
  DE: '독일',
  FR: '프랑스',
  CA: '캐나다',
  AU: '호주',
  BR: '브라질',
  IN: '인도',
  RU: '러시아',
  MX: '멕시코',
  ES: '스페인',
  IT: '이탈리아',
  TH: '태국',
  VN: '베트남',
  PH: '필리핀',
  ID: '인도네시아',
  MY: '말레이시아',
  SG: '싱가포르',
  TW: '대만',
  HK: '홍콩',
  NZ: '뉴질랜드',
  SE: '스웨덴',
  NO: '노르웨이',
  FI: '핀란드',
  DK: '덴마크',
  NL: '네덜란드',
  CH: '스위스',
  AT: '오스트리아',
  PL: '폴란드',
  TR: '터키',
  SA: '사우디아라비아',
  AE: '아랍에미리트',
  EG: '이집트',
  ZA: '남아프리카',
  AR: '아르헨티나',
  CL: '칠레',
  CO: '콜롬비아',
  PE: '페루',
};

/**
 * Get Korean name for a country code, fallback to the code itself.
 */
export function getCountryName(countryCode: string): string {
  return COUNTRY_NAMES[countryCode.toUpperCase()] || countryCode.toUpperCase();
}
