export interface Country {
  iso: string;
  name: string;
  dialCode: string;
}

export const DEFAULT_COUNTRY_ISO = "AE";

export const countries: Country[] = [
  { iso: "AE", name: "United Arab Emirates", dialCode: "+971" },
  { iso: "SA", name: "Saudi Arabia", dialCode: "+966" },
  { iso: "QA", name: "Qatar", dialCode: "+974" },
  { iso: "KW", name: "Kuwait", dialCode: "+965" },
  { iso: "BH", name: "Bahrain", dialCode: "+973" },
  { iso: "OM", name: "Oman", dialCode: "+968" },
  { iso: "US", name: "United States", dialCode: "+1" },
  { iso: "GB", name: "United Kingdom", dialCode: "+44" },
  { iso: "CA", name: "Canada", dialCode: "+1" },
  { iso: "IN", name: "India", dialCode: "+91" },
  { iso: "PK", name: "Pakistan", dialCode: "+92" },
  { iso: "BD", name: "Bangladesh", dialCode: "+880" },
  { iso: "EG", name: "Egypt", dialCode: "+20" },
  { iso: "JO", name: "Jordan", dialCode: "+962" },
  { iso: "LB", name: "Lebanon", dialCode: "+961" },
  { iso: "TR", name: "Turkey", dialCode: "+90" },
  { iso: "DE", name: "Germany", dialCode: "+49" },
  { iso: "FR", name: "France", dialCode: "+33" },
  { iso: "AU", name: "Australia", dialCode: "+61" },
  { iso: "AF", name: "Afghanistan", dialCode: "+93" },
  { iso: "AL", name: "Albania", dialCode: "+355" },
  { iso: "DZ", name: "Algeria", dialCode: "+213" },
  { iso: "AR", name: "Argentina", dialCode: "+54" },
  { iso: "AM", name: "Armenia", dialCode: "+374" },
  { iso: "AT", name: "Austria", dialCode: "+43" },
  { iso: "AZ", name: "Azerbaijan", dialCode: "+994" },
  { iso: "BE", name: "Belgium", dialCode: "+32" },
  { iso: "BR", name: "Brazil", dialCode: "+55" },
  { iso: "CN", name: "China", dialCode: "+86" },
  { iso: "CO", name: "Colombia", dialCode: "+57" },
  { iso: "HR", name: "Croatia", dialCode: "+385" },
  { iso: "CY", name: "Cyprus", dialCode: "+357" },
  { iso: "CZ", name: "Czech Republic", dialCode: "+420" },
  { iso: "DK", name: "Denmark", dialCode: "+45" },
  { iso: "ET", name: "Ethiopia", dialCode: "+251" },
  { iso: "FI", name: "Finland", dialCode: "+358" },
  { iso: "GR", name: "Greece", dialCode: "+30" },
  { iso: "HK", name: "Hong Kong", dialCode: "+852" },
  { iso: "HU", name: "Hungary", dialCode: "+36" },
  { iso: "ID", name: "Indonesia", dialCode: "+62" },
  { iso: "IR", name: "Iran", dialCode: "+98" },
  { iso: "IQ", name: "Iraq", dialCode: "+964" },
  { iso: "IE", name: "Ireland", dialCode: "+353" },
  { iso: "IL", name: "Israel", dialCode: "+972" },
  { iso: "IT", name: "Italy", dialCode: "+39" },
  { iso: "JP", name: "Japan", dialCode: "+81" },
  { iso: "KE", name: "Kenya", dialCode: "+254" },
  { iso: "KR", name: "South Korea", dialCode: "+82" },
  { iso: "MY", name: "Malaysia", dialCode: "+60" },
  { iso: "MX", name: "Mexico", dialCode: "+52" },
  { iso: "MA", name: "Morocco", dialCode: "+212" },
  { iso: "NL", name: "Netherlands", dialCode: "+31" },
  { iso: "NZ", name: "New Zealand", dialCode: "+64" },
  { iso: "NG", name: "Nigeria", dialCode: "+234" },
  { iso: "NO", name: "Norway", dialCode: "+47" },
  { iso: "PH", name: "Philippines", dialCode: "+63" },
  { iso: "PL", name: "Poland", dialCode: "+48" },
  { iso: "PT", name: "Portugal", dialCode: "+351" },
  { iso: "RO", name: "Romania", dialCode: "+40" },
  { iso: "RU", name: "Russia", dialCode: "+7" },
  { iso: "SG", name: "Singapore", dialCode: "+65" },
  { iso: "ZA", name: "South Africa", dialCode: "+27" },
  { iso: "ES", name: "Spain", dialCode: "+34" },
  { iso: "LK", name: "Sri Lanka", dialCode: "+94" },
  { iso: "SE", name: "Sweden", dialCode: "+46" },
  { iso: "CH", name: "Switzerland", dialCode: "+41" },
  { iso: "SY", name: "Syria", dialCode: "+963" },
  { iso: "TH", name: "Thailand", dialCode: "+66" },
  { iso: "TN", name: "Tunisia", dialCode: "+216" },
  { iso: "UA", name: "Ukraine", dialCode: "+380" },
  { iso: "VN", name: "Vietnam", dialCode: "+84" },
  { iso: "YE", name: "Yemen", dialCode: "+967" },
];

export function getCountryByIso(iso: string): Country | undefined {
  return countries.find((country) => country.iso === iso);
}

export function countryFlag(iso: string): string {
  return iso
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

export const countriesByDialLength = [...countries].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);
