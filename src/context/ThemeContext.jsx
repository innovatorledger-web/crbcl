import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '@/api';

const THEME_STORAGE_KEY = 'crbcl_theme_preferences';

export const VALID_ACCENTS = [
  {
    key: 'crbcl',
    label: 'CRBCL Crimson (Default)',
    color: '#8B2626',
    bgHsl: '4 60% 38%',
    darkHsl: '4 55% 50%',
    sidebarHsl: '4 60% 38%',
    darkSidebarHsl: '4 55% 55%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '30 25% 96%',
      fg: '20 22% 11%',
      card: '30 20% 99%',
      cardFg: '20 22% 11%',
      secondary: '28 22% 91%',
      secondaryFg: '20 22% 14%',
      muted: '28 18% 92%',
      mutedFg: '20 14% 38%',
      border: '28 18% 84%',
      input: '28 18% 82%',
      sidebarBg: '28 24% 92%',
      sidebarFg: '20 22% 14%',
      sidebarAccent: '28 24% 85%',
      sidebarAccentFg: '20 22% 10%',
      sidebarBorder: '28 18% 83%',
    },
    darkSurface: {
      bg: '20 20% 7%',
      fg: '30 15% 94%',
      card: '20 18% 11%',
      cardFg: '30 15% 94%',
      secondary: '20 16% 16%',
      secondaryFg: '30 15% 92%',
      muted: '20 14% 16%',
      mutedFg: '30 12% 68%',
      border: '20 14% 21%',
      input: '20 14% 21%',
      sidebarBg: '20 22% 9%',
      sidebarFg: '30 15% 92%',
      sidebarAccent: '20 18% 17%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '20 15% 20%',
    },
  },
  {
    key: 'burgundy',
    label: 'Deep Burgundy',
    color: '#821D30',
    bgHsl: '348 62% 34%',
    darkHsl: '348 58% 50%',
    sidebarHsl: '348 62% 34%',
    darkSidebarHsl: '348 58% 52%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: true,
    lightSurface: {
      bg: '348 42% 95%',
      fg: '348 30% 12%',
      card: '348 30% 99%',
      cardFg: '348 30% 12%',
      secondary: '348 34% 90%',
      secondaryFg: '348 30% 14%',
      muted: '348 30% 90%',
      mutedFg: '348 18% 36%',
      border: '348 28% 82%',
      input: '348 26% 80%',
      sidebarBg: '348 45% 90%',
      sidebarFg: '348 32% 13%',
      sidebarAccent: '348 42% 83%',
      sidebarAccentFg: '348 35% 10%',
      sidebarBorder: '348 30% 80%',
    },
    darkSurface: {
      bg: '348 30% 8%',
      fg: '348 18% 95%',
      card: '348 26% 12%',
      cardFg: '348 18% 95%',
      secondary: '348 22% 17%',
      secondaryFg: '348 18% 93%',
      muted: '348 20% 17%',
      mutedFg: '348 14% 70%',
      border: '348 20% 23%',
      input: '348 20% 23%',
      sidebarBg: '348 32% 10%',
      sidebarFg: '348 18% 93%',
      sidebarAccent: '348 26% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '348 22% 21%',
    },
  },
  {
    key: 'earth',
    label: 'Warm Earth & Clay',
    color: '#9E4A22',
    bgHsl: '24 65% 38%',
    darkHsl: '24 75% 55%',
    sidebarHsl: '24 65% 38%',
    darkSidebarHsl: '24 75% 55%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '24 35% 10%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '24 46% 94%',
      fg: '24 32% 12%',
      card: '24 34% 98.5%',
      cardFg: '24 32% 12%',
      secondary: '24 36% 89%',
      secondaryFg: '24 32% 14%',
      muted: '24 32% 89%',
      mutedFg: '24 20% 36%',
      border: '24 30% 80%',
      input: '24 28% 78%',
      sidebarBg: '24 48% 89%',
      sidebarFg: '24 34% 13%',
      sidebarAccent: '24 44% 82%',
      sidebarAccentFg: '24 36% 10%',
      sidebarBorder: '24 32% 79%',
    },
    darkSurface: {
      bg: '24 30% 8%',
      fg: '24 18% 94%',
      card: '24 26% 12%',
      cardFg: '24 18% 94%',
      secondary: '24 22% 17%',
      secondaryFg: '24 18% 92%',
      muted: '24 20% 17%',
      mutedFg: '24 14% 69%',
      border: '24 20% 23%',
      input: '24 20% 23%',
      sidebarBg: '24 32% 10%',
      sidebarFg: '24 18% 93%',
      sidebarAccent: '24 26% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '24 22% 21%',
    },
  },
  {
    key: 'forest',
    label: 'Evergreen & Sage',
    color: '#267344',
    bgHsl: '145 52% 30%',
    darkHsl: '145 55% 50%',
    sidebarHsl: '145 52% 30%',
    darkSidebarHsl: '145 55% 50%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '145 40% 9%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '145 36% 94%',
      fg: '145 32% 11%',
      card: '145 26% 98.5%',
      cardFg: '145 32% 11%',
      secondary: '145 28% 89%',
      secondaryFg: '145 32% 13%',
      muted: '145 24% 89%',
      mutedFg: '145 18% 35%',
      border: '145 24% 80%',
      input: '145 22% 78%',
      sidebarBg: '145 38% 89%',
      sidebarFg: '145 34% 12%',
      sidebarAccent: '145 34% 82%',
      sidebarAccentFg: '145 36% 9%',
      sidebarBorder: '145 26% 79%',
    },
    darkSurface: {
      bg: '145 28% 7%',
      fg: '145 16% 94%',
      card: '145 24% 11%',
      cardFg: '145 16% 94%',
      secondary: '145 20% 16%',
      secondaryFg: '145 16% 92%',
      muted: '145 18% 16%',
      mutedFg: '145 14% 69%',
      border: '145 18% 22%',
      input: '145 18% 22%',
      sidebarBg: '145 30% 9%',
      sidebarFg: '145 16% 93%',
      sidebarAccent: '145 24% 17%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '145 20% 20%',
    },
  },
  {
    key: 'prairie',
    label: 'Prairie Sun & Gold',
    color: '#A57313',
    bgHsl: '38 82% 33%',
    darkHsl: '38 82% 52%',
    sidebarHsl: '38 82% 33%',
    darkSidebarHsl: '38 82% 52%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '20 25% 10%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '42 56% 93%',
      fg: '36 35% 11%',
      card: '42 40% 98.5%',
      cardFg: '36 35% 11%',
      secondary: '42 44% 88%',
      secondaryFg: '36 35% 13%',
      muted: '42 38% 88%',
      mutedFg: '38 22% 35%',
      border: '42 36% 78%',
      input: '42 34% 76%',
      sidebarBg: '42 58% 87%',
      sidebarFg: '36 36% 12%',
      sidebarAccent: '42 52% 80%',
      sidebarAccentFg: '36 38% 9%',
      sidebarBorder: '42 38% 77%',
    },
    darkSurface: {
      bg: '38 28% 7%',
      fg: '40 18% 94%',
      card: '38 24% 11%',
      cardFg: '40 18% 94%',
      secondary: '38 20% 16%',
      secondaryFg: '40 18% 92%',
      muted: '38 18% 16%',
      mutedFg: '40 14% 69%',
      border: '38 18% 22%',
      input: '38 18% 22%',
      sidebarBg: '38 30% 9%',
      sidebarFg: '40 18% 93%',
      sidebarAccent: '38 24% 17%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '38 20% 20%',
    },
  },
  {
    key: 'ocean',
    label: 'Deep River Blue',
    color: '#245C99',
    bgHsl: '215 65% 40%',
    darkHsl: '215 62% 49%',
    sidebarHsl: '215 65% 40%',
    darkSidebarHsl: '215 62% 49%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '215 48% 94%',
      fg: '215 35% 12%',
      card: '215 35% 98.5%',
      cardFg: '215 35% 12%',
      secondary: '215 38% 89%',
      secondaryFg: '215 35% 14%',
      muted: '215 34% 89%',
      mutedFg: '215 20% 36%',
      border: '215 30% 80%',
      input: '215 28% 78%',
      sidebarBg: '215 50% 89%',
      sidebarFg: '215 36% 13%',
      sidebarAccent: '215 46% 82%',
      sidebarAccentFg: '215 38% 10%',
      sidebarBorder: '215 32% 79%',
    },
    darkSurface: {
      bg: '215 34% 8%',
      fg: '215 20% 95%',
      card: '215 28% 12%',
      cardFg: '215 20% 95%',
      secondary: '215 24% 17%',
      secondaryFg: '215 20% 93%',
      muted: '215 22% 17%',
      mutedFg: '215 16% 70%',
      border: '215 22% 23%',
      input: '215 22% 23%',
      sidebarBg: '215 36% 10%',
      sidebarFg: '215 20% 93%',
      sidebarAccent: '215 28% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '215 24% 21%',
    },
  },
  {
    key: 'teal',
    label: 'Boreal Spruce Teal',
    color: '#217A6C',
    bgHsl: '174 60% 32%',
    darkHsl: '174 58% 48%',
    sidebarHsl: '174 60% 32%',
    darkSidebarHsl: '174 58% 48%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '174 42% 9%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '174 42% 94%',
      fg: '174 34% 11%',
      card: '174 30% 98.5%',
      cardFg: '174 34% 11%',
      secondary: '174 34% 89%',
      secondaryFg: '174 34% 13%',
      muted: '174 30% 89%',
      mutedFg: '174 20% 35%',
      border: '174 26% 79%',
      input: '174 24% 77%',
      sidebarBg: '174 44% 88%',
      sidebarFg: '174 36% 12%',
      sidebarAccent: '174 40% 81%',
      sidebarAccentFg: '174 38% 9%',
      sidebarBorder: '174 28% 78%',
    },
    darkSurface: {
      bg: '174 32% 7%',
      fg: '174 18% 94%',
      card: '174 26% 11%',
      cardFg: '174 18% 94%',
      secondary: '174 22% 16%',
      secondaryFg: '174 18% 92%',
      muted: '174 20% 16%',
      mutedFg: '174 15% 69%',
      border: '174 20% 22%',
      input: '174 20% 22%',
      sidebarBg: '174 34% 9%',
      sidebarFg: '174 18% 93%',
      sidebarAccent: '174 26% 17%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '174 22% 20%',
    },
  },
  {
    key: 'neutral',
    label: 'Refined Slate',
    color: '#485669',
    bgHsl: '220 22% 35%',
    darkHsl: '220 20% 50%',
    sidebarHsl: '220 22% 35%',
    darkSidebarHsl: '220 20% 52%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '220 20% 94%',
      fg: '220 22% 12%',
      card: '220 16% 98.5%',
      cardFg: '220 22% 12%',
      secondary: '220 18% 89%',
      secondaryFg: '220 22% 14%',
      muted: '220 16% 89%',
      mutedFg: '220 14% 37%',
      border: '220 16% 81%',
      input: '220 16% 79%',
      sidebarBg: '220 22% 89%',
      sidebarFg: '220 24% 13%',
      sidebarAccent: '220 20% 82%',
      sidebarAccentFg: '220 26% 10%',
      sidebarBorder: '220 18% 80%',
    },
    darkSurface: {
      bg: '220 20% 8%',
      fg: '220 14% 94%',
      card: '220 18% 12%',
      cardFg: '220 14% 94%',
      secondary: '220 16% 17%',
      secondaryFg: '220 14% 92%',
      muted: '220 14% 17%',
      mutedFg: '220 12% 69%',
      border: '220 15% 23%',
      input: '220 15% 23%',
      sidebarBg: '220 22% 10%',
      sidebarFg: '220 14% 93%',
      sidebarAccent: '220 18% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '220 16% 21%',
    },
  },
  {
    key: 'pink',
    label: 'Pink',
    color: '#D81B60',
    bgHsl: '335 78% 45%',
    darkHsl: '335 75% 49%',
    sidebarHsl: '335 78% 45%',
    darkSidebarHsl: '335 75% 49%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: true,
    lightSurface: {
      bg: '335 58% 95%',
      fg: '335 34% 12%',
      card: '335 42% 98.5%',
      cardFg: '335 34% 12%',
      secondary: '335 46% 90%',
      secondaryFg: '335 34% 14%',
      muted: '335 42% 90%',
      mutedFg: '335 22% 36%',
      border: '335 36% 82%',
      input: '335 34% 80%',
      sidebarBg: '335 60% 90%',
      sidebarFg: '335 36% 13%',
      sidebarAccent: '335 54% 83%',
      sidebarAccentFg: '335 38% 10%',
      sidebarBorder: '335 38% 80%',
    },
    darkSurface: {
      bg: '335 32% 8%',
      fg: '335 18% 95%',
      card: '335 28% 12%',
      cardFg: '335 18% 95%',
      secondary: '335 24% 17%',
      secondaryFg: '335 18% 93%',
      muted: '335 22% 17%',
      mutedFg: '335 15% 70%',
      border: '335 22% 23%',
      input: '335 22% 23%',
      sidebarBg: '335 34% 10%',
      sidebarFg: '335 18% 93%',
      sidebarAccent: '335 28% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '335 24% 21%',
    },
  },
  {
    key: 'light-pink',
    label: 'Light Pink',
    color: '#E57399',
    bgHsl: '340 72% 62%',
    darkHsl: '340 76% 70%',
    sidebarHsl: '340 72% 62%',
    darkSidebarHsl: '340 76% 70%',
    fgHsl: '340 40% 12%',
    darkFgHsl: '340 40% 12%',
    logoNeedsLightPill: true,
    lightSurface: {
      bg: '340 65% 96%',
      fg: '340 32% 13%',
      card: '340 48% 99%',
      cardFg: '340 32% 13%',
      secondary: '340 50% 91%',
      secondaryFg: '340 32% 15%',
      muted: '340 46% 91%',
      mutedFg: '340 20% 37%',
      border: '340 40% 84%',
      input: '340 38% 82%',
      sidebarBg: '340 65% 91%',
      sidebarFg: '340 34% 13%',
      sidebarAccent: '340 58% 84%',
      sidebarAccentFg: '340 36% 10%',
      sidebarBorder: '340 42% 82%',
    },
    darkSurface: {
      bg: '340 28% 9%',
      fg: '340 18% 95%',
      card: '340 24% 13%',
      cardFg: '340 18% 95%',
      secondary: '340 22% 18%',
      secondaryFg: '340 18% 93%',
      muted: '340 20% 18%',
      mutedFg: '340 14% 71%',
      border: '340 20% 24%',
      input: '340 20% 24%',
      sidebarBg: '340 30% 11%',
      sidebarFg: '340 18% 93%',
      sidebarAccent: '340 24% 19%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '340 22% 22%',
    },
  },
  {
    key: 'purple',
    label: 'Purple',
    color: '#7B1FA2',
    bgHsl: '280 65% 40%',
    darkHsl: '280 60% 56%',
    sidebarHsl: '280 65% 40%',
    darkSidebarHsl: '280 60% 58%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '0 0% 100%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '280 48% 95%',
      fg: '280 32% 12%',
      card: '280 34% 98.5%',
      cardFg: '280 32% 12%',
      secondary: '280 38% 90%',
      secondaryFg: '280 32% 14%',
      muted: '280 34% 90%',
      mutedFg: '280 20% 36%',
      border: '280 30% 82%',
      input: '280 28% 80%',
      sidebarBg: '280 50% 90%',
      sidebarFg: '280 34% 13%',
      sidebarAccent: '280 46% 83%',
      sidebarAccentFg: '280 36% 10%',
      sidebarBorder: '280 32% 80%',
    },
    darkSurface: {
      bg: '280 30% 8%',
      fg: '280 18% 95%',
      card: '280 26% 12%',
      cardFg: '280 18% 95%',
      secondary: '280 22% 17%',
      secondaryFg: '280 18% 93%',
      muted: '280 20% 17%',
      mutedFg: '280 15% 70%',
      border: '280 20% 23%',
      input: '280 20% 23%',
      sidebarBg: '280 32% 10%',
      sidebarFg: '280 18% 93%',
      sidebarAccent: '280 26% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '280 22% 21%',
    },
  },
  {
    key: 'light-purple',
    label: 'Light Purple',
    color: '#9575CD',
    bgHsl: '265 62% 66%',
    darkHsl: '265 68% 70%',
    sidebarHsl: '265 62% 66%',
    darkSidebarHsl: '265 68% 70%',
    fgHsl: '265 40% 12%',
    darkFgHsl: '265 40% 12%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '265 56% 95%',
      fg: '265 32% 13%',
      card: '265 40% 99%',
      cardFg: '265 32% 13%',
      secondary: '265 44% 91%',
      secondaryFg: '265 32% 15%',
      muted: '265 40% 91%',
      mutedFg: '265 20% 37%',
      border: '265 34% 83%',
      input: '265 32% 81%',
      sidebarBg: '265 58% 90%',
      sidebarFg: '265 34% 13%',
      sidebarAccent: '265 52% 83%',
      sidebarAccentFg: '265 36% 10%',
      sidebarBorder: '265 36% 81%',
    },
    darkSurface: {
      bg: '265 28% 9%',
      fg: '265 18% 95%',
      card: '265 24% 13%',
      cardFg: '265 18% 95%',
      secondary: '265 22% 18%',
      secondaryFg: '265 18% 93%',
      muted: '265 20% 18%',
      mutedFg: '265 14% 71%',
      border: '265 20% 24%',
      input: '265 20% 24%',
      sidebarBg: '265 30% 11%',
      sidebarFg: '265 18% 93%',
      sidebarAccent: '265 24% 19%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '265 22% 22%',
    },
  },
  {
    key: 'sky-blue',
    label: 'Sky Blue',
    color: '#0284C7',
    bgHsl: '199 88% 36%',
    darkHsl: '199 82% 52%',
    sidebarHsl: '199 88% 36%',
    darkSidebarHsl: '199 82% 52%',
    fgHsl: '0 0% 100%',
    darkFgHsl: '200 40% 10%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '199 62% 94%',
      fg: '199 38% 11%',
      card: '199 44% 98.5%',
      cardFg: '199 38% 11%',
      secondary: '199 48% 89%',
      secondaryFg: '199 38% 13%',
      muted: '199 44% 89%',
      mutedFg: '199 22% 35%',
      border: '199 38% 80%',
      input: '199 36% 78%',
      sidebarBg: '199 64% 89%',
      sidebarFg: '199 38% 12%',
      sidebarAccent: '199 58% 81%',
      sidebarAccentFg: '199 40% 9%',
      sidebarBorder: '199 40% 78%',
    },
    darkSurface: {
      bg: '199 34% 8%',
      fg: '199 20% 95%',
      card: '199 28% 12%',
      cardFg: '199 20% 95%',
      secondary: '199 24% 17%',
      secondaryFg: '199 20% 93%',
      muted: '199 22% 17%',
      mutedFg: '199 16% 70%',
      border: '199 22% 23%',
      input: '199 22% 23%',
      sidebarBg: '199 36% 10%',
      sidebarFg: '199 20% 93%',
      sidebarAccent: '199 28% 18%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '199 24% 21%',
    },
  },
  {
    key: 'yellow',
    label: 'Yellow',
    color: '#EAB308',
    bgHsl: '45 96% 45%',
    darkHsl: '45 95% 52%',
    sidebarHsl: '45 96% 45%',
    darkSidebarHsl: '45 95% 52%',
    fgHsl: '20 25% 10%',
    darkFgHsl: '20 25% 10%',
    logoNeedsLightPill: false,
    lightSurface: {
      bg: '46 72% 93%',
      fg: '38 38% 11%',
      card: '46 52% 98.5%',
      cardFg: '38 38% 11%',
      secondary: '46 58% 88%',
      secondaryFg: '38 38% 13%',
      muted: '46 52% 88%',
      mutedFg: '38 24% 34%',
      border: '46 46% 77%',
      input: '46 44% 75%',
      sidebarBg: '46 74% 86%',
      sidebarFg: '38 40% 11%',
      sidebarAccent: '46 68% 78%',
      sidebarAccentFg: '38 42% 8%',
      sidebarBorder: '46 48% 75%',
    },
    darkSurface: {
      bg: '42 28% 7%',
      fg: '45 20% 94%',
      card: '42 24% 11%',
      cardFg: '45 20% 94%',
      secondary: '42 20% 16%',
      secondaryFg: '45 20% 92%',
      muted: '42 18% 16%',
      mutedFg: '44 15% 70%',
      border: '42 18% 22%',
      input: '42 18% 22%',
      sidebarBg: '42 30% 9%',
      sidebarFg: '45 20% 93%',
      sidebarAccent: '42 24% 17%',
      sidebarAccentFg: '0 0% 100%',
      sidebarBorder: '42 20% 20%',
    },
  },
];

const THEME_CSS_VARS = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--border',
  '--input',
  '--sidebar-background',
  '--sidebar-foreground',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--primary',
  '--primary-foreground',
  '--ring',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-ring',
  '--chart-1',
];

export const DEFAULT_PREFERENCES = {
  theme_mode: 'system', // 'light' | 'dark' | 'system'
  accent_theme: 'crbcl',
  density: 'comfortable', // 'comfortable' | 'compact'
  sidebar_collapsed: false,
  card_radius: 'rounded', // 'rounded' | 'subtle'
  reduced_motion: false,
  high_contrast: false,
  default_landing_dashboard: null,
};

function getStoredPreferences() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PREFERENCES, ...parsed };
    }
  } catch (e) {
    console.warn('Failed to parse stored theme preferences:', e);
  }
  return { ...DEFAULT_PREFERENCES };
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [preferences, setPreferences] = useState(getStoredPreferences);
  const [systemIsDark, setSystemIsDark] = useState(() => {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [isSyncing, setIsSyncing] = useState(false);

  // Monitor system dark mode changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => setSystemIsDark(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  // Compute active dark mode state and resolved palette
  const isDark = preferences.theme_mode === 'dark' || (preferences.theme_mode === 'system' && systemIsDark);
  const currentAccentKey = preferences.accent_theme ? preferences.accent_theme.replace('_', '-') : 'crbcl';
  const activeAccent = VALID_ACCENTS.find((a) => a.key === currentAccentKey) || VALID_ACCENTS[0];

  // Apply DOM classes and inline CSS properties immediately whenever preferences or system dark changes
  useEffect(() => {
    const root = document.documentElement;

    // Preserve original white branding on login, authentication, and public intake routes
    const pathname = typeof window !== 'undefined' ? (window.location.pathname || '') : '';
    const isStaticLightRoute = ['/login', '/admin/login', '/register', '/forgot-password', '/reset-password', '/crbcl-intake-form'].some(
      (p) => pathname === p || pathname.startsWith(p + '/')
    );

    if (isStaticLightRoute) {
      root.classList.remove('dark');
      VALID_ACCENTS.forEach(({ key }) => {
        root.classList.remove(`theme-${key}`);
        if (key.includes('-')) {
          root.classList.remove(`theme-${key.replace('-', '_')}`);
        }
      });
      root.classList.add('theme-crbcl');
      THEME_CSS_VARS.forEach((cssVar) => root.style.removeProperty(cssVar));
      return;
    }

    // Dark mode
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    // Accent theme classes
    VALID_ACCENTS.forEach(({ key }) => {
      root.classList.remove(`theme-${key}`);
      if (key.includes('-')) {
        root.classList.remove(`theme-${key.replace('-', '_')}`);
      }
    });
    root.classList.add(`theme-${activeAccent.key}`);

    // Apply surface and accent CSS variables across the entire workspace
    const surface = isDark ? activeAccent.darkSurface : activeAccent.lightSurface;
    const primaryHsl = isDark ? (activeAccent.darkHsl || activeAccent.bgHsl) : activeAccent.bgHsl;
    const sidebarPrimaryHsl = isDark
      ? (activeAccent.darkSidebarHsl || activeAccent.darkHsl || activeAccent.bgHsl)
      : (activeAccent.sidebarHsl || activeAccent.bgHsl);
    const fgHsl = isDark ? (activeAccent.darkFgHsl || activeAccent.fgHsl || '0 0% 100%') : (activeAccent.fgHsl || '0 0% 100%');

    root.style.setProperty('--background', surface.bg);
    root.style.setProperty('--foreground', surface.fg);
    root.style.setProperty('--card', surface.card);
    root.style.setProperty('--card-foreground', surface.cardFg);
    root.style.setProperty('--popover', surface.card);
    root.style.setProperty('--popover-foreground', surface.cardFg);
    root.style.setProperty('--secondary', surface.secondary);
    root.style.setProperty('--secondary-foreground', surface.secondaryFg);
    root.style.setProperty('--muted', surface.muted);
    root.style.setProperty('--muted-foreground', surface.mutedFg);
    root.style.setProperty('--border', surface.border);
    root.style.setProperty('--input', surface.input);
    root.style.setProperty('--sidebar-background', surface.sidebarBg);
    root.style.setProperty('--sidebar-foreground', surface.sidebarFg);
    root.style.setProperty('--sidebar-accent', surface.sidebarAccent);
    root.style.setProperty('--sidebar-accent-foreground', surface.sidebarAccentFg);
    root.style.setProperty('--sidebar-border', surface.sidebarBorder);

    root.style.setProperty('--primary', primaryHsl);
    root.style.setProperty('--ring', primaryHsl);
    root.style.setProperty('--sidebar-primary', sidebarPrimaryHsl);
    root.style.setProperty('--sidebar-ring', sidebarPrimaryHsl);
    root.style.setProperty('--primary-foreground', fgHsl);
    root.style.setProperty('--sidebar-primary-foreground', fgHsl);
    root.style.setProperty('--chart-1', primaryHsl);

    // Density
    if (preferences.density === 'compact') {
      root.classList.add('density-compact');
    } else {
      root.classList.remove('density-compact');
    }

    // Radius
    root.classList.remove('radius-rounded', 'radius-subtle');
    root.classList.add(`radius-${preferences.card_radius === 'subtle' ? 'subtle' : 'rounded'}`);

    // High contrast (re-applied after palette surface tokens)
    if (preferences.high_contrast) {
      root.classList.add('high-contrast');
      if (isDark) {
        root.style.setProperty('--border', '30 15% 45%');
        root.style.setProperty('--foreground', '0 0% 100%');
        root.style.setProperty('--card-foreground', '0 0% 100%');
        root.style.setProperty('--muted-foreground', '30 10% 85%');
        root.style.setProperty('--sidebar-foreground', '0 0% 100%');
      } else {
        root.style.setProperty('--border', '30 15% 55%');
        root.style.setProperty('--foreground', '0 0% 5%');
        root.style.setProperty('--card-foreground', '0 0% 5%');
        root.style.setProperty('--muted-foreground', '20 10% 20%');
        root.style.setProperty('--sidebar-foreground', '0 0% 5%');
      }
    } else {
      root.classList.remove('high-contrast');
    }

    // Reduced motion
    if (preferences.reduced_motion) {
      root.classList.add('reduced-motion');
    } else {
      root.classList.remove('reduced-motion');
    }

    // Persist to local storage
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(preferences));
    } catch (e) {
      console.warn('Failed to save theme preferences to localStorage:', e);
    }
  }, [preferences, isDark, activeAccent]);

  // Pull server-authoritative preferences on mount or auth refresh
  const syncWithServer = useCallback(async () => {
    try {
      const res = await api.get('/api/v1/users/me/preferences');
      if (res && res.appearance) {
        setPreferences((prev) => ({
          ...prev,
          ...res.appearance,
        }));
      }
    } catch {
      // Not authenticated or offline, local preferences remain active
    }
  }, []);

  useEffect(() => {
    syncWithServer();
  }, [syncWithServer]);

  // Update preferences with immediate local application and backend persistence
  const updatePreferences = useCallback(async (partial) => {
    let updated;
    setPreferences((prev) => {
      updated = { ...prev, ...partial };
      return updated;
    });

    setIsSyncing(true);
    try {
      await api.put('/api/v1/users/me/preferences', {
        appearance: {
          theme_mode: updated.theme_mode,
          accent_theme: updated.accent_theme,
          density: updated.density,
          sidebar_collapsed: updated.sidebar_collapsed,
          card_radius: updated.card_radius,
          reduced_motion: updated.reduced_motion,
          high_contrast: updated.high_contrast,
          default_landing_dashboard: updated.default_landing_dashboard || null,
        },
      });
      return { success: true };
    } catch (err) {
      console.warn('Failed to persist preferences to server:', err);
      return { success: false, error: err };
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Reset to CRBCL Defaults
  const resetToDefaults = useCallback(async () => {
    return await updatePreferences(DEFAULT_PREFERENCES);
  }, [updatePreferences]);

  const value = {
    preferences,
    isDark,
    activeAccent,
    isSyncing,
    updatePreferences,
    resetToDefaults,
    syncWithServer,
    // Convenience setters
    setThemeMode: (mode) => updatePreferences({ theme_mode: mode }),
    setAccentTheme: (accent) => updatePreferences({ accent_theme: accent }),
    setDensity: (density) => updatePreferences({ density }),
    setSidebarCollapsed: (collapsed) => updatePreferences({ sidebar_collapsed: collapsed }),
    setCardRadius: (radius) => updatePreferences({ card_radius: radius }),
    setReducedMotion: (reduced) => updatePreferences({ reduced_motion: reduced }),
    setHighContrast: (contrast) => updatePreferences({ high_contrast: contrast }),
    setDefaultLandingDashboard: (path) => updatePreferences({ default_landing_dashboard: path }),
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
