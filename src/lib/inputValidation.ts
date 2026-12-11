import type React from 'react';

/**
 * Sanitiza nombres de personas en tiempo real:
 * Permite letras (incluyendo tildes y ñ), espacios, apóstrofes y guiones.
 * Bloquea dígitos y símbolos especiales. NO usar en emails ni contraseñas.
 */
export function sanitizePersonName(raw: string): string {
  return raw
    .replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s'.-]/g, '')
    .replace(/\s{2,}/g, ' ');
}

/**
 * Normaliza texto para búsqueda instantánea insensible a mayúsculas y tildes.
 */
export function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Bloquea caracteres no numéricos en inputs type="number" (como e, E, +, -).
 */
export function blockInvalidNumberKeys(
  e: React.KeyboardEvent<HTMLInputElement>,
  allowDecimal = false,
): void {
  const blocked = allowDecimal ? ['e', 'E', '+', '-'] : ['e', 'E', '+', '-', '.', ','];
  if (blocked.includes(e.key)) {
    e.preventDefault();
  }
}