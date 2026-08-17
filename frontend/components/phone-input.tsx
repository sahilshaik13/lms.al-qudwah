'use client';

import { useEffect, useState } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';
import {
  countries,
  countryFlag,
  DEFAULT_COUNTRY_ISO,
  getCountryByIso,
} from '@/lib/countries';
import { formatPhoneNumber, parsePhoneNumber } from '@/lib/phone-utils';

interface PhoneInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  defaultCountry?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function PhoneInput({
  id,
  value,
  onChange,
  defaultCountry = DEFAULT_COUNTRY_ISO,
  required,
  disabled,
  placeholder = '501234567',
  className,
}: PhoneInputProps) {
  const [open, setOpen] = useState(false);
  const parsed = parsePhoneNumber(value, defaultCountry);
  const [countryIso, setCountryIso] = useState(parsed.countryIso);
  const [nationalNumber, setNationalNumber] = useState(parsed.nationalNumber);

  useEffect(() => {
    const next = parsePhoneNumber(value, defaultCountry);
    setCountryIso(next.countryIso);
    setNationalNumber(next.nationalNumber);
  }, [value, defaultCountry]);

  const selectedCountry = getCountryByIso(countryIso) ?? getCountryByIso(defaultCountry)!;

  const emitChange = (iso: string, national: string) => {
    onChange(formatPhoneNumber(iso, national));
  };

  return (
    <div className={cn('flex gap-2', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="shrink-0 gap-1 px-3 font-normal"
            aria-label="Select country code"
          >
            <span>{countryFlag(selectedCountry.iso)}</span>
            <span>{selectedCountry.dialCode}</span>
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[320px] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search country..." />
            <CommandList>
              <CommandEmpty>No country found.</CommandEmpty>
              <CommandGroup>
                {countries.map((country) => (
                  <CommandItem
                    key={country.iso}
                    value={`${country.name} ${country.dialCode} ${country.iso}`}
                    onSelect={() => {
                      setCountryIso(country.iso);
                      emitChange(country.iso, nationalNumber);
                      setOpen(false);
                    }}
                  >
                    <span className="mr-2">{countryFlag(country.iso)}</span>
                    <span className="flex-1 truncate">{country.name}</span>
                    <span className="text-muted-foreground">{country.dialCode}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <Input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder={placeholder}
        value={nationalNumber}
        required={required}
        disabled={disabled}
        className="flex-1"
        onChange={(event) => {
          const next = event.target.value.replace(/[^\d\s-]/g, '');
          setNationalNumber(next);
          emitChange(countryIso, next);
        }}
      />
    </div>
  );
}
