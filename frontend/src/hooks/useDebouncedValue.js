import { useEffect, useState } from 'react';

/**
 * Menunda pembaruan nilai input (default 300 ms) dan memangkas spasi tepi
 * untuk mencegah request berlebihan dan race condition saat mengetik cepat.
 */
export function useDebouncedValue(value, delayMs = 300) {
  const [debouncedValue, setDebouncedValue] = useState(() =>
    typeof value === 'string' ? value.trim() : value
  );

  useEffect(() => {
    const normalized = typeof value === 'string' ? value.trim() : value;
    const timer = setTimeout(() => {
      setDebouncedValue(normalized);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debouncedValue;
}

export default useDebouncedValue;
