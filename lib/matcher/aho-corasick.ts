import type { ActiveMuteScope, MatchResult, MuteScope } from '../types';

export const SCOPE_BITS: Readonly<Record<ActiveMuteScope, number>> = {
  home: 1,
  groups: 2,
  search: 4,
  direct: 8,
};

export function scopesToMask(scopes: readonly MuteScope[]): number {
  let mask = 0;
  for (const scope of scopes) {
    if (scope !== 'comments') {
      mask |= SCOPE_BITS[scope];
    }
  }
  return mask;
}

const NON_ASCII_WORD_RE = /^[\p{L}\p{N}\p{M}\p{Pc}]$/u;
const UNICODE_LETTER_RE = /^\p{L}$/u;
const COMBINING_MARK_RE = /^\p{M}$/u;

function isCombiningMark(ch: string): boolean {
  return ch.charCodeAt(0) >= 128 && COMBINING_MARK_RE.test(ch);
}

function isLetterCodePoint(text: string, index: number, forward: boolean): boolean {
  let pos = index;
  while (forward ? pos < text.length : pos > 0) {
    let charStart = pos;
    let charLen = 1;
    if (forward) {
      const code = text.codePointAt(pos) ?? 0;
      charLen = code > 0xffff ? 2 : 1;
    } else {
      const low = text.charCodeAt(pos - 1);
      if (pos >= 2 && low >= 0xdc00 && low <= 0xdfff) {
        const high = text.charCodeAt(pos - 2);
        if (high >= 0xd800 && high <= 0xdbff) {
          charStart = pos - 2;
          charLen = 2;
        } else {
          charStart = pos - 1;
        }
      } else {
        charStart = pos - 1;
      }
    }

    const ch = text.slice(charStart, charStart + charLen);
    if (!isCombiningMark(ch)) {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 128) {
        return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
      }
      return UNICODE_LETTER_RE.test(ch);
    }
    pos = forward ? charStart + charLen : charStart;
  }
  return false;
}

function isWordRunAt(text: string, charStart: number): boolean {
  const code = text.codePointAt(charStart) ?? 0;
  if (code === 39 || code === 0x2018 || code === 0x2019) {
    return (
      isLetterCodePoint(text, charStart, false) && isLetterCodePoint(text, charStart + 1, true)
    );
  }
  if (code < 128) {
    return (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 95
    );
  }
  const ch = text.slice(charStart, charStart + (code > 0xffff ? 2 : 1));
  return NON_ASCII_WORD_RE.test(ch);
}

export function isWordBoundary(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) {
    return true;
  }
  const prevUnit = text.charCodeAt(index - 1);
  const nextUnit = text.charCodeAt(index);
  if (prevUnit >= 0xd800 && prevUnit <= 0xdbff && nextUnit >= 0xdc00 && nextUnit <= 0xdfff) {
    return false;
  }

  let prevStart = index - 1;
  if (index >= 2 && prevUnit >= 0xdc00 && prevUnit <= 0xdfff) {
    const prevHigh = text.charCodeAt(index - 2);
    if (prevHigh >= 0xd800 && prevHigh <= 0xdbff) {
      prevStart = index - 2;
    }
  }

  return !isWordRunAt(text, prevStart) || !isWordRunAt(text, index);
}

export interface PlainRuleEntry {
  readonly ruleId: string;
  readonly pattern: string;
  readonly matchKey: string;
  readonly scopesMask: number;
  readonly expiresAt: number | null;
  readonly matchWholeWord: boolean;
}

interface StoredOutput {
  readonly ruleId: string;
  readonly pattern: string;
  readonly patternLength: number;
  readonly scopesMask: number;
  readonly expiresAt: number | null;
  readonly matchWholeWord: boolean;
}

interface TrieNode {
  readonly next: Map<number, number>;
  fail: number;
  dictLink: number;
  outputs: StoredOutput[] | null;
}

export class AhoCorasickMatcher {
  private readonly nodes: TrieNode[];
  readonly size: number;

  constructor(entries: readonly PlainRuleEntry[]) {
    this.nodes = [{ next: new Map(), fail: 0, dictLink: -1, outputs: null }];
    this.size = entries.length;

    for (const entry of entries) {
      if (entry.matchKey.length === 0) {
        continue;
      }
      let state = 0;
      for (let i = 0; i < entry.matchKey.length; i += 1) {
        const unit = entry.matchKey.charCodeAt(i);
        const currentNode = this.nodes[state];
        let nextState = currentNode?.next.get(unit);
        if (nextState === undefined) {
          nextState = this.nodes.length;
          this.nodes.push({ next: new Map(), fail: 0, dictLink: -1, outputs: null });
          currentNode?.next.set(unit, nextState);
        }
        state = nextState;
      }

      const terminal = this.nodes[state];
      if (terminal) {
        const output: StoredOutput = {
          ruleId: entry.ruleId,
          pattern: entry.pattern,
          patternLength: entry.matchKey.length,
          scopesMask: entry.scopesMask,
          expiresAt: entry.expiresAt,
          matchWholeWord: entry.matchWholeWord,
        };
        if (terminal.outputs === null) {
          terminal.outputs = [output];
        } else {
          terminal.outputs.push(output);
        }
      }
    }

    this.buildFailureLinks();
  }

  private buildFailureLinks(): void {
    const queue: number[] = [];
    const root = this.nodes[0];
    if (!root) {
      return;
    }

    for (const child of root.next.values()) {
      const childNode = this.nodes[child];
      if (childNode) {
        childNode.fail = 0;
        childNode.dictLink = -1;
        queue.push(child);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const state = queue[head] ?? 0;
      head += 1;
      const node = this.nodes[state];
      if (!node) {
        continue;
      }

      for (const [unit, child] of node.next) {
        const childNode = this.nodes[child];
        if (!childNode) {
          continue;
        }
        let fallback = node.fail;
        while (fallback !== 0 && !this.nodes[fallback]?.next.has(unit)) {
          fallback = this.nodes[fallback]?.fail ?? 0;
        }
        const failTarget = this.nodes[fallback]?.next.get(unit) ?? 0;
        childNode.fail = failTarget;
        const failNode = this.nodes[failTarget];
        childNode.dictLink = failNode?.outputs !== null ? failTarget : (failNode?.dictLink ?? -1);
        queue.push(child);
      }
    }
  }

  findMatch(text: string, scopeBit: number, now: number): MatchResult | null {
    if (this.size === 0 || text.length === 0) {
      return null;
    }

    let state = 0;
    for (let i = 0; i < text.length; i += 1) {
      const unit = text.charCodeAt(i);
      while (state !== 0 && !this.nodes[state]?.next.has(unit)) {
        state = this.nodes[state]?.fail ?? 0;
      }
      const nextState = this.nodes[state]?.next.get(unit);
      if (nextState !== undefined) {
        state = nextState;
      }

      const currentNode = this.nodes[state];
      if (!currentNode || (currentNode.outputs === null && currentNode.dictLink === -1)) {
        continue;
      }

      const endIndex = i + 1;
      let endBoundaryCached: boolean | null = null;
      let outState = currentNode.outputs !== null ? state : currentNode.dictLink;

      while (outState !== -1) {
        const outNode = this.nodes[outState];
        if (!outNode) {
          break;
        }
        if (outNode.outputs !== null) {
          for (const entry of outNode.outputs) {
            if ((entry.scopesMask & scopeBit) === 0) {
              continue;
            }
            if (entry.expiresAt !== null && entry.expiresAt <= now) {
              continue;
            }
            if (entry.matchWholeWord) {
              if (endBoundaryCached === null) {
                endBoundaryCached = isWordBoundary(text, endIndex);
              }
              if (!endBoundaryCached) {
                continue;
              }
              const startIndex = endIndex - entry.patternLength;
              if (!isWordBoundary(text, startIndex)) {
                continue;
              }
            }
            return {
              ruleId: entry.ruleId,
              pattern: entry.pattern,
            };
          }
        }
        outState = outNode.dictLink;
      }
    }

    return null;
  }
}
