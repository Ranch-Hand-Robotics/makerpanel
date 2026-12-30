// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

export function thumbnailVariants(panel, manifest) {
  const value = typeof panel.thumbnail === 'string' ? panel.thumbnail : '';
  if (value && typeof panel.thumbnailDark === 'string' && panel.thumbnailDark) {
    return { light: value, dark: panel.thumbnailDark };
  }
  const generated = manifest?.panels?.[panel.slug];
  if (typeof generated?.light === 'string' && typeof generated?.dark === 'string') {
    return { light: generated.light, dark: generated.dark };
  }
  if (!value || /makerpanel\.(png|jpg)|makericon\./i.test(value)) return null;
  return { light: value, dark: value };
}