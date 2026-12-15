import { createContext } from 'react';
import { pickSite, useSiteSettings } from './cms';

export function useBrandName() {
  const { data } = useSiteSettings();
  const names = [
    pickSite(data, 'brand.name'),
    pickSite(data, 'brand.global.product_name'),
    import.meta.env.VITE_PUBLIC_PLATFORM_NAME,
  ];
  return names.map((n) => n?.trim()).find((n) => n && n !== 'SecondPlanet') || defaultBrand;
}

export const defaultBrand = 'OpenGravity';
export const BrandContext = createContext(defaultBrand);
