import { isValidCpf, normalizeCpf, deduplicateCpfs } from '../cpf.js';

describe('CPF Utilities', () => {
  describe('isValidCpf', () => {
    it('should validate a correct CPF', () => {
      expect(isValidCpf('11144477735')).toBe(true);
    });
    
    it('should reject an invalid CPF', () => {
      expect(isValidCpf('11144477734')).toBe(false);
    });
    
    it('should reject CPF with wrong length', () => {
      expect(isValidCpf('123456')).toBe(false);
      expect(isValidCpf('1234567890123')).toBe(false);
    });
    
    it('should reject CPF with all same digits', () => {
      expect(isValidCpf('11111111111')).toBe(false);
      expect(isValidCpf('00000000000')).toBe(false);
    });
  });
  
  describe('normalizeCpf', () => {
    it('should normalize a valid CPF with formatting', () => {
      expect(normalizeCpf('111.444.777-35')).toBe('11144477735');
    });
    
    it('should return null for invalid CPF', () => {
      expect(normalizeCpf('123.456.789-00')).toBeNull();
    });
  });
  
  describe('deduplicateCpfs', () => {
    it('should remove duplicate CPFs', () => {
      const input = ['11144477735', '11144477735', '98765432100'];
      expect(deduplicateCpfs(input)).toEqual(['11144477735', '98765432100']);
    });
    
    it('should remove invalid CPFs', () => {
      const input = ['11144477735', 'invalid', '00000000000'];
      expect(deduplicateCpfs(input)).toEqual(['11144477735']);
    });
  });
});

