export interface PasswordRule {
  id: 'minLength' | 'uppercase' | 'lowercase' | 'number' | 'special';
  label: string;
  errorMessage: string;
  test: (password: string) => boolean;
}

export const PASSWORD_POLICY_RULES: readonly PasswordRule[] = [
  {
    id: 'minLength',
    label: 'Mínimo 10 caracteres',
    errorMessage: 'La contraseña debe tener al menos 10 caracteres.',
    test: (pw) => pw.length >= 10,
  },
  {
    id: 'uppercase',
    label: 'Al menos 1 mayúscula (A-Z)',
    errorMessage: 'La contraseña debe incluir al menos una letra mayúscula.',
    test: (pw) => /[A-Z]/.test(pw),
  },
  {
    id: 'lowercase',
    label: 'Al menos 1 minúscula (a-z)',
    errorMessage: 'La contraseña debe incluir al menos una letra minúscula.',
    test: (pw) => /[a-z]/.test(pw),
  },
  {
    id: 'number',
    label: 'Al menos 1 número (0-9)',
    errorMessage: 'La contraseña debe incluir al menos un número.',
    test: (pw) => /[0-9]/.test(pw),
  },
  {
    id: 'special',
    label: 'Al menos 1 carácter especial (!@#$...)',
    errorMessage: 'La contraseña debe incluir al menos un carácter especial (ej. !@#$%).',
    test: (pw) => /[^A-Za-z0-9]/.test(pw),
  },
];

export function validateStrongPassword(password: string): string | null {
  for (const rule of PASSWORD_POLICY_RULES) {
    if (!rule.test(password)) {
      return rule.errorMessage;
    }
  }
  return null;
}

export function isStrongPassword(password: string): boolean {
  return validateStrongPassword(password) === null;
}
