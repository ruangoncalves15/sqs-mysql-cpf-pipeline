import { CpfSchema } from '../types/index.js';

/**
 * Validates and normalizes a CPF string
 */
export function normalizeCpf(cpf: string): string | null {
  const cleaned = cpf.replace(/\D/g, '');
  
  try {
    CpfSchema.parse(cleaned);
    return cleaned;
  } catch {
    return null;
  }
}

/**
 * Validates CPF without throwing
 */
export function isValidCpf(cpf: string): boolean {
  try {
    CpfSchema.parse(cpf);
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes duplicates from an array of CPFs
 */
export function deduplicateCpfs(cpfs: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  
  for (const cpf of cpfs) {
    const normalized = normalizeCpf(cpf);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  
  return result;
}

/**
 * Validates and filters an array of CPF strings
 */
export function validateAndFilterCpfs(cpfs: string[]): string[] {
  return cpfs
    .map(cpf => normalizeCpf(cpf))
    .filter((cpf): cpf is string => cpf !== null);
}

