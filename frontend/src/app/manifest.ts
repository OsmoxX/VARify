import type { MetadataRoute } from 'next';

/** Manifest PWA — 1:1 z Django `matches/static/matches/manifest.json`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'VARify - Mecze i Wyniki na żywo',
    short_name: 'VARify',
    description: 'Najlepsze statystyki, mecze na żywo i analityk AI.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#121212',
    theme_color: '#121212',
    lang: 'pl',
    icons: [
      { src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    screenshots: [
      { src: '/images/pwa-screenshot-mobile.png', sizes: '930x1714', type: 'image/png', label: 'VARify – Mecze na żywo (Mobile)' },
      { src: '/images/pwa-screenshot-wide.png', sizes: '2904x1714', type: 'image/png', form_factor: 'wide', label: 'VARify – Mecze na żywo (Desktop)' },
    ],
  };
}
