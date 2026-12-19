import { describe, expect, it } from 'vitest';
import { fileError } from '@/lib/dataset-files';
describe('Supported dataset formats', () => {
  it.each(['sales.csv', 'sales.XLSX', 'sales.json'])('accepts %s', name => { expect(fileError(name)).toBeNull(); });
  it.each(['sales.pdf', 'sales.csv.exe', 'sales.xls'])('rejects %s', name => { expect(fileError(name)).toBe('Please choose a CSV, XLSX or JSON file.'); });
});
