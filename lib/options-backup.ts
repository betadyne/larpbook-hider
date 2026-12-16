import type { ImportMode, ImportResult } from './storage';
import { type HideMode, MAX_IMPORT_BYTES } from './types';

function pluralRules(count: number): string {
  return count === 1 ? '1 rule' : `${count} rules`;
}

export function buildBackupFilename(now = Date.now()): string {
  const datePart = new Date(now).toISOString().slice(0, 10);
  return `larpbook-hider-backup-${datePart}.json`;
}

export function validateSelectedFileSize(byteSize: number): string | null {
  if (byteSize > MAX_IMPORT_BYTES) {
    return 'Import file exceeds the 1 MB maximum size limit.';
  }
  return null;
}

export function formatHideModeLabel(mode: HideMode): string {
  return mode === 'hide' ? 'Complete Hide' : 'Placeholder Banner';
}

export function formatImportSummary(
  result: Extract<ImportResult, { ok: true }>,
  mode: ImportMode,
): string {
  if (mode === 'replace') {
    const countLabel =
      result.importedCount === 1 ? '1 imported rule' : `${result.importedCount} imported rules`;
    const base = `Replaced rules with ${countLabel}.`;
    if (result.appliedHideMode) {
      return `${base} Feed hide mode set to ${formatHideModeLabel(result.appliedHideMode)}.`;
    }
    return base;
  }

  const skippedText =
    result.skippedDuplicates > 0
      ? ` (${result.skippedDuplicates} ${result.skippedDuplicates === 1 ? 'duplicate' : 'duplicates'} skipped)`
      : '';

  if (result.importedCount === 0) {
    return `No new rules added${skippedText}. Local hide mode preserved.`;
  }
  return `Merged ${pluralRules(result.importedCount)}${skippedText}. Local hide mode preserved.`;
}
