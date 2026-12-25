import React, { useEffect, useRef, useState } from 'react';

// Isi berat (peta, iframe) baru dipasang saat hampir terlihat, agar tidak berebut jaringan dengan bagian atas halaman.
export function MountWhenNear({ fallback, children }) {
  const placeholder = useRef(null);
  const [isNear, setIsNear] = useState(() => typeof window.IntersectionObserver === 'undefined');

  useEffect(() => {
    if (isNear) return undefined;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) setIsNear(true); },
      { rootMargin: '400px 0px' }
    );
    observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [isNear]);

  return isNear ? children : <div ref={placeholder}>{fallback}</div>;
}
