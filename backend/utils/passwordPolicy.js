// Customer password rule: at least 6 characters, mixing letters and numbers. The frontend mirrors this
// in src/utils/validation.js (validatePassword); keep the two in step.
export const PASSWORD_RULE_MESSAGE = 'Password must be at least 6 characters and include both letters and numbers.';

export function passwordProblem(password) {
  if (typeof password !== 'string') return PASSWORD_RULE_MESSAGE;
  return password.length >= 6 && /[A-Za-z]/.test(password) && /\d/.test(password) ? null : PASSWORD_RULE_MESSAGE;
}
