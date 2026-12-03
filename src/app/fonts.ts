import { Instrument_Sans, Unbounded } from 'next/font/google';

/** Heavy, extended display face for the landing page headlines. */
export const display = Unbounded({
  subsets: ['latin'],
  weight: ['500', '700', '800', '900'],
  variable: '--font-unbounded',
  display: 'swap',
});

/** Friendly grotesque for landing body copy. */
export const body = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument',
  display: 'swap',
});
