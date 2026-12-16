import { describe, expect, it } from 'vitest';
import {
  buildBackupFilename,
  formatHideModeLabel,
  formatImportSummary,
  validateSelectedFileSize,
} from './options-backup';
import { MAX_IMPORT_BYTES } from './types';

describe('lib/options-backup', () => {
  it('builds a deterministic dated JSON backup filename', () => {
    const ts = Date.UTC(2026, 11, 14, 6, 30, 0);
    expect(buildBackupFilename(ts)).toBe('larpbook-hider-backup-2026-12-14.json');
  });

  it('rejects oversized files before reading file text', () => {
    expect(validateSelectedFileSize(0)).toBeNull();
    expect(validateSelectedFileSize(MAX_IMPORT_BYTES)).toBeNull();
    expect(validateSelectedFileSize(MAX_IMPORT_BYTES + 1)).toBe(
      'Import file exceeds the 1 MB maximum size limit.',
    );
  });

  it('formats hide mode labels cleanly in English', () => {
    expect(formatHideModeLabel('hide')).toBe('Complete Hide');
    expect(formatHideModeLabel('placeholder')).toBe('Placeholder Banner');
  });

  it('formats clear English summaries for Merge and Replace imports without em/en dashes', () => {
    expect(
      formatImportSummary(
        {
          ok: true,
          importedCount: 1,
          skippedDuplicates: 0,
          regeneratedIds: 0,
          appliedHideMode: null,
        },
        'merge',
      ),
    ).toBe('Merged 1 rule. Local hide mode preserved.');

    expect(
      formatImportSummary(
        {
          ok: true,
          importedCount: 3,
          skippedDuplicates: 2,
          regeneratedIds: 1,
          appliedHideMode: null,
        },
        'merge',
      ),
    ).toBe('Merged 3 rules (2 duplicates skipped). Local hide mode preserved.');

    expect(
      formatImportSummary(
        {
          ok: true,
          importedCount: 0,
          skippedDuplicates: 4,
          regeneratedIds: 0,
          appliedHideMode: null,
        },
        'merge',
      ),
    ).toBe('No new rules added (4 duplicates skipped). Local hide mode preserved.');

    expect(
      formatImportSummary(
        {
          ok: true,
          importedCount: 5,
          skippedDuplicates: 0,
          regeneratedIds: 0,
          appliedHideMode: 'placeholder',
        },
        'replace',
      ),
    ).toBe('Replaced rules with 5 imported rules. Feed hide mode set to Placeholder Banner.');

    expect(
      formatImportSummary(
        {
          ok: true,
          importedCount: 1,
          skippedDuplicates: 0,
          regeneratedIds: 0,
          appliedHideMode: null,
        },
        'replace',
      ),
    ).toBe('Replaced rules with 1 imported rule.');
  });
});
