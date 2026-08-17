import {
  countriesByDialLength,
  DEFAULT_COUNTRY_ISO,
  getCountryByIso,
} from "./countries";

export function parsePhoneNumber(value: string, defaultIso = DEFAULT_COUNTRY_ISO) {
  const trimmed = value.trim();
  if (!trimmed) {
    const country = getCountryByIso(defaultIso)!;
    return { countryIso: country.iso, nationalNumber: "" };
  }

  const normalized = trimmed.startsWith("+")
    ? `+${trimmed.slice(1).replace(/\D/g, "")}`
    : `+${trimmed.replace(/\D/g, "")}`;

  for (const country of countriesByDialLength) {
    if (normalized.startsWith(country.dialCode)) {
      return {
        countryIso: country.iso,
        nationalNumber: normalized.slice(country.dialCode.length),
      };
    }
  }

  const fallback = getCountryByIso(defaultIso)!;
  return {
    countryIso: fallback.iso,
    nationalNumber: trimmed.replace(/\D/g, ""),
  };
}

export function formatPhoneNumber(countryIso: string, nationalNumber: string): string {
  const country = getCountryByIso(countryIso);
  const digits = nationalNumber.replace(/\D/g, "");
  if (!country || !digits) return "";
  return `${country.dialCode}${digits}`;
}

export function isValidPhoneNumber(value: string): boolean {
  const parsed = parsePhoneNumber(value);
  const e164 = formatPhoneNumber(parsed.countryIso, parsed.nationalNumber);
  return /^\+[1-9]\d{7,14}$/.test(e164);
}

export function formatPhoneDisplay(value: string): string {
  if (!value) return "";
  const parsed = parsePhoneNumber(value);
  const country = getCountryByIso(parsed.countryIso);
  if (!country) return value;
  return `${country.dialCode} ${parsed.nationalNumber}`;
}
