import { describe, expect, it } from 'vitest';
import { MAX_REGEX_RULES, MAX_RULES, MAX_SCAN_CODE_POINTS, type MuteRule } from '../types';
import { compileMatcher } from './compiler';
import { countCodePoints, normalizeText, truncateCodePoints } from './normalizer';
import { validatePlainPattern, validateRegexPattern, validateRulePattern } from './validator';

function makeRule(overrides: Partial<MuteRule> & { id: string; pattern: string }): MuteRule {
  return {
    isRegex: false,
    matchWholeWord: false,
    caseSensitive: false,
    enabled: true,
    scopes: ['home', 'groups', 'search', 'direct'],
    expiresAt: null,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('normalizer', () => {
  describe('countCodePoints', () => {
    it('counts ASCII and BMP characters accurately', () => {
      expect(countCodePoints('')).toBe(0);
      expect(countCodePoints('spoiler')).toBe(7);
      expect(countCodePoints('café')).toBe(4);
    });

    it('counts astral emojis as one code point each instead of two UTF-16 code units', () => {
      expect(countCodePoints('😀')).toBe(1);
      expect(countCodePoints('😀'.repeat(200))).toBe(200);
    });
  });

  describe('truncateCodePoints', () => {
    it('returns the full string when within the code-point limit', () => {
      expect(truncateCodePoints('hello 😀', 10)).toBe('hello 😀');
    });

    it('truncates without splitting UTF-16 surrogate pairs', () => {
      const emojis = '😀'.repeat(10);
      const truncated = truncateCodePoints(emojis, 5);
      expect(truncated).toBe('😀'.repeat(5));
      expect(countCodePoints(truncated)).toBe(5);
    });
  });

  describe('normalizeText', () => {
    it('applies NFKC normalization to full-width, styled math, and NFD accented text', () => {
      expect(normalizeText('ＳＰＯＩＬＥＲ')).toBe('SPOILER');
      expect(normalizeText('𝐬𝐩𝐨𝐢𝐥𝐞𝐫')).toBe('spoiler');
      expect(normalizeText('cafe\u0301')).toBe('café');
    });

    it('strips invisible obfuscation characters and letter-flanked ZWJ', () => {
      expect(normalizeText('s\u200Bpoi\u200Cl\uFEFFe\u00ADr\u2060')).toBe('spoiler');
      expect(normalizeText('s\u200Dpoiler')).toBe('spoiler');
      expect(normalizeText('s\u200D\u200Dpoiler')).toBe('spoiler');
      expect(normalizeText('1\u200D2')).toBe('12');
    });

    it('preserves compound ZWJ emojis intact', () => {
      expect(normalizeText('👨‍👩‍👧‍👦')).toBe('👨‍👩‍👧‍👦');
      expect(normalizeText('👩‍💻 coding')).toBe('👩‍💻 coding');
      expect(normalizeText('🏳️‍🌈 pride ❤️‍🔥')).toBe('🏳️‍🌈 pride ❤️‍🔥');
    });

    it('collapses repeated whitespace, tabs, newlines, and NBSP then trims', () => {
      expect(normalizeText('  spoiler\n\t  alert\u00A0now  ')).toBe('spoiler alert now');
    });
  });
});

describe('validator', () => {
  describe('validatePlainPattern', () => {
    it('rejects empty, whitespace-only, and zero-width-only patterns', () => {
      expect(validatePlainPattern('')).toMatchObject({ ok: false, code: 'EMPTY_PATTERN' });
      expect(validatePlainPattern('   \n\t  ')).toMatchObject({ ok: false, code: 'EMPTY_PATTERN' });
      expect(validatePlainPattern('\u200B\u200B')).toMatchObject({
        ok: false,
        code: 'EMPTY_PATTERN',
      });
    });

    it('accepts up to 200 code points including emojis and rejects 201 code points', () => {
      expect(validatePlainPattern('😀'.repeat(200))).toEqual({ ok: true });
      expect(validatePlainPattern('😀'.repeat(201))).toMatchObject({
        ok: false,
        code: 'PATTERN_TOO_LONG',
      });
    });
  });

  describe('validateRegexPattern', () => {
    it('rejects empty and overlong regex patterns', () => {
      expect(validateRegexPattern('   ')).toMatchObject({ ok: false, code: 'EMPTY_PATTERN' });
      expect(validateRegexPattern('a'.repeat(201))).toMatchObject({
        ok: false,
        code: 'PATTERN_TOO_LONG',
      });
    });

    it('enforces /u flag syntax parity and rejects invalid escapes', () => {
      expect(validateRegexPattern('\\-')).toMatchObject({
        ok: false,
        code: 'INVALID_REGEX_SYNTAX',
      });
      expect(validateRegexPattern('\\a')).toMatchObject({
        ok: false,
        code: 'INVALID_REGEX_SYNTAX',
      });
      expect(validateRegexPattern('[unclosed')).toMatchObject({
        ok: false,
        code: 'INVALID_REGEX_SYNTAX',
      });
    });

    it('rejects empty-string and match-all patterns', () => {
      for (const pattern of ['foo|', '.*', 'a*', '^$', '(?:)', '(?:cat|dog)?']) {
        expect(validateRegexPattern(pattern), pattern).toMatchObject({
          ok: false,
          code: 'MATCHES_EMPTY_STRING',
        });
      }
    });

    it('rejects nested quantifiers, quantified alternations, backreferences, and excessive wildcards', () => {
      const unsafePatterns = [
        '(a+)+',
        '(a*)*',
        '([a-z]+)*$',
        '((a+))+',
        '(a{1,5})+',
        '(a|a)+',
        '(foo|bar)*',
        '(foo)\\1',
        '(?<x>a)\\k<x>',
        '.*.*.*x',
        '.+.+.+y',
        'a{101}',
        'a{1,200}',
      ];

      for (const pattern of unsafePatterns) {
        expect(validateRegexPattern(pattern), pattern).toMatchObject({
          ok: false,
          code: 'UNSAFE_REGEX_REDOS',
        });
      }
    });

    it('accepts safe and legitimate /u regex patterns', () => {
      const safePatterns = [
        'spoilers?',
        '(?:cat|dog)',
        '(?:big )?spoiler',
        '\\b(?:marvel|dc)\\b',
        'c\\+\\+',
        '[a+b*]+',
        'foo.*bar',
        'a.*b.*c',
        '\\d{4}-\\d{2}-\\d{2}',
        '\\p{Emoji_Presentation}+',
      ];

      for (const pattern of safePatterns) {
        expect(validateRegexPattern(pattern), pattern).toEqual({ ok: true });
      }
    });
  });

  describe('validateRulePattern', () => {
    it('routes validation based on isRegex flag', () => {
      expect(validateRulePattern('(a+)+', false)).toEqual({ ok: true });
      expect(validateRulePattern('(a+)+', true)).toMatchObject({
        ok: false,
        code: 'UNSAFE_REGEX_REDOS',
      });
    });
  });
});

describe('compileMatcher', () => {
  it('matches single words, multi-word phrases, and overlapping dictionary patterns', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'r1', pattern: 'he' }),
      makeRule({ id: 'r2', pattern: 'she' }),
      makeRule({ id: 'r3', pattern: 'his' }),
      makeRule({ id: 'r4', pattern: 'hers' }),
      makeRule({ id: 'r5', pattern: 'season finale' }),
    ]);

    expect(matcher.match('ushers in the room', 'home')).toEqual({
      ruleId: 'r2',
      pattern: 'she',
    });
    expect(matcher.match('Massive SEASON FINALE recap', 'home')).toEqual({
      ruleId: 'r5',
      pattern: 'season finale',
    });
    expect(matcher.match('quiet afternoon', 'home')).toBeNull();
  });

  it('matches punctuation, symbols, NFD/full-width normalization, and obfuscated posts', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'cpp', pattern: 'C++' }),
      makeRule({ id: 'tag', pattern: '#spoiler' }),
      makeRule({ id: 'mention', pattern: '@user' }),
      makeRule({ id: 'cafe', pattern: 'cafe\u0301' }),
      makeRule({ id: 'fw', pattern: 'ＳＰＯＩＬＥＲ' }),
    ]);

    expect(matcher.match('Learning C++ today', 'home')).toEqual({ ruleId: 'cpp', pattern: 'C++' });
    expect(matcher.match('Watch out for #SPOILER alerts', 'home')).toEqual({
      ruleId: 'tag',
      pattern: '#spoiler',
    });
    expect(matcher.match('Ping @user later', 'home')).toEqual({
      ruleId: 'mention',
      pattern: '@user',
    });
    expect(matcher.match('Best CAFÉ in town', 'home')).toEqual({
      ruleId: 'cafe',
      pattern: 'cafe\u0301',
    });
    expect(matcher.match('Huge s\u200Bpoi\u200Dler ahead', 'home')).toEqual({
      ruleId: 'fw',
      pattern: 'ＳＰＯＩＬＥＲ',
    });
  });

  it('preserves compound ZWJ emojis without false-matching component emojis', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'family', pattern: '👨‍👩‍👧‍👦' }),
      makeRule({ id: 'dev', pattern: '👩‍💻' }),
      makeRule({ id: 'flag', pattern: '🏳️‍🌈' }),
      makeRule({ id: 'heart', pattern: '❤️‍🔥' }),
    ]);

    expect(matcher.match('Happy family 👨‍👩‍👧‍👦 day', 'home')).toEqual({
      ruleId: 'family',
      pattern: '👨‍👩‍👧‍👦',
    });
    expect(matcher.match('Late night 👩‍💻 session', 'home')).toEqual({
      ruleId: 'dev',
      pattern: '👩‍💻',
    });
    expect(matcher.match('Just a 👨 and a 👩', 'home')).toBeNull();
  });

  it('enforces Unicode whole-word boundaries, combining marks, and intra-word apostrophes', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'ai', pattern: 'ai', matchWholeWord: true }),
      makeRule({ id: 'can', pattern: 'can', matchWholeWord: true }),
      makeRule({ id: 'cant', pattern: "can't", matchWholeWord: true }),
      makeRule({ id: 'emoji', pattern: '😀', matchWholeWord: true }),
      makeRule({ id: 'cpp', pattern: 'C++', matchWholeWord: true }),
      makeRule({ id: 'tag', pattern: '#spoiler', matchWholeWord: true }),
    ]);

    for (const nonMatch of [
      'rain',
      'said',
      'ai1',
      '1ai',
      '_ai',
      'ai_',
      'ai\u0301',
      'AC++',
      '#spoilers',
    ]) {
      expect(matcher.match(nonMatch, 'home'), nonMatch).toBeNull();
    }

    expect(matcher.match('ai!', 'home')).toEqual({ ruleId: 'ai', pattern: 'ai' });
    expect(matcher.match('my ai-tool', 'home')).toEqual({ ruleId: 'ai', pattern: 'ai' });
    expect(matcher.match('a ai, please', 'home')).toEqual({ ruleId: 'ai', pattern: 'ai' });
    expect(matcher.match('a😀b', 'home')).toEqual({ ruleId: 'emoji', pattern: '😀' });
    expect(matcher.match('I love C++.', 'home')).toEqual({ ruleId: 'cpp', pattern: 'C++' });
    expect(matcher.match('This is #spoiler!', 'home')).toEqual({
      ruleId: 'tag',
      pattern: '#spoiler',
    });

    // Intra-word apostrophes join letters, while outer quotes are boundaries
    expect(matcher.match("we can't go", 'home')).toEqual({
      ruleId: 'cant',
      pattern: "can't",
    });
    expect(matcher.match("he said 'can' today", 'home')).toEqual({
      ruleId: 'can',
      pattern: 'can',
    });
    expect(matcher.match('he said \u2018can\u2019 today', 'home')).toEqual({
      ruleId: 'can',
      pattern: 'can',
    });

    const canOnlyMatcher = compileMatcher([
      makeRule({ id: 'can', pattern: 'can', matchWholeWord: true }),
    ]);
    expect(canOnlyMatcher.match("we can't go", 'home')).toBeNull();
    expect(canOnlyMatcher.match('we can\u2019t go', 'home')).toBeNull();
    expect(canOnlyMatcher.match("can'\u0338t", 'home')).toBeNull();
  });

  it('respects case sensitivity for both plain and regex rules', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'plain-cs', pattern: 'Spoiler', caseSensitive: true }),
      makeRule({ id: 'regex-cs', pattern: 'LEAK\\d+', isRegex: true, caseSensitive: true }),
    ]);

    expect(matcher.match('spoiler alert', 'home')).toBeNull();
    expect(matcher.match('Spoiler alert', 'home')).toEqual({
      ruleId: 'plain-cs',
      pattern: 'Spoiler',
    });
    expect(matcher.match('leak42', 'home')).toBeNull();
    expect(matcher.match('LEAK42', 'home')).toEqual({
      ruleId: 'regex-cs',
      pattern: 'LEAK\\d+',
    });
  });

  it('ignores matchWholeWord when isRegex is true and skips corrupted/ReDoS regex rules safely', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'bad-syntax', pattern: '[unclosed', isRegex: true }),
      makeRule({ id: 'bad-empty', pattern: '.*', isRegex: true }),
      makeRule({ id: 'bad-redos', pattern: '(a+)+b', isRegex: true }),
      makeRule({
        id: 'good-alt',
        pattern: 'cat|dog',
        isRegex: true,
        matchWholeWord: true,
      }),
    ]);

    expect(matcher.regexRuleCount).toBe(1);
    expect(matcher.match('a dog runs', 'home')).toEqual({
      ruleId: 'good-alt',
      pattern: 'cat|dog',
    });
    expect(matcher.match('a cat runs', 'home')).toEqual({
      ruleId: 'good-alt',
      pattern: 'cat|dog',
    });
  });

  it('filters rules by scope, enabled state, and comments-only fallback', () => {
    const matcher = compileMatcher([
      makeRule({ id: 'disabled', pattern: 'never', enabled: false }),
      makeRule({ id: 'empty-scope', pattern: 'noscope', scopes: [] }),
      makeRule({ id: 'comments-only', pattern: 'commentword', scopes: ['comments'] }),
      makeRule({ id: 'home-comments', pattern: 'homeword', scopes: ['home', 'comments'] }),
      makeRule({ id: 'direct-only', pattern: 'tagged', scopes: ['direct'] }),
      makeRule({ id: 'groups-search', pattern: 'drama', scopes: ['groups', 'search'] }),
    ]);

    expect(matcher.match('never noscope commentword', 'home')).toBeNull();
    expect(matcher.match('homeword', 'home')).toEqual({
      ruleId: 'home-comments',
      pattern: 'homeword',
    });
    expect(matcher.match('homeword', 'groups')).toBeNull();
    expect(matcher.match('tagged', 'home')).toBeNull();
    expect(matcher.match('tagged', 'direct')).toEqual({ ruleId: 'direct-only', pattern: 'tagged' });
    expect(matcher.match('drama', 'groups')).toEqual({
      ruleId: 'groups-search',
      pattern: 'drama',
    });
    expect(matcher.match('drama', 'search')).toEqual({
      ruleId: 'groups-search',
      pattern: 'drama',
    });
  });

  it('stops matching immediately once expiresAt <= now without recompiling', () => {
    const expiresAt = 1_700_005_000_000;
    const matcher = compileMatcher([
      makeRule({ id: 'temp-plain', pattern: 'spoiler', expiresAt }),
      makeRule({ id: 'temp-regex', pattern: 'leak\\d+', isRegex: true, expiresAt }),
    ]);

    expect(matcher.match('spoiler here', 'home', expiresAt - 1)).toEqual({
      ruleId: 'temp-plain',
      pattern: 'spoiler',
    });
    expect(matcher.match('leak99 here', 'home', expiresAt - 1)).toEqual({
      ruleId: 'temp-regex',
      pattern: 'leak\\d+',
    });

    expect(matcher.match('spoiler here', 'home', expiresAt)).toBeNull();
    expect(matcher.match('leak99 here', 'home', expiresAt + 1)).toBeNull();
  });

  it('supports matchNormalized without double normalization and enforces MAX_SCAN_CODE_POINTS', () => {
    const matcher = compileMatcher([makeRule({ id: 'sp', pattern: 'spoiler' })]);
    const normalized = normalizeText('  Big   ＳＰＯＩＬＥＲ  ');
    expect(matcher.matchNormalized(normalized, 'home')).toEqual({
      ruleId: 'sp',
      pattern: 'spoiler',
    });

    const padding = 'x'.repeat(MAX_SCAN_CODE_POINTS);
    expect(matcher.match(`${padding} spoiler`, 'home')).toBeNull();
    expect(matcher.match(`${'x'.repeat(MAX_SCAN_CODE_POINTS - 8)} spoiler`, 'home')).toEqual({
      ruleId: 'sp',
      pattern: 'spoiler',
    });
  });

  it('enforces defensive MAX_RULES and MAX_REGEX_RULES compilation caps', () => {
    const manyRules: MuteRule[] = [];
    for (let i = 0; i < MAX_REGEX_RULES + 10; i += 1) {
      manyRules.push(makeRule({ id: `rx-${i}`, pattern: `rxword${i}x`, isRegex: true }));
    }
    for (let i = 0; i < MAX_RULES + 50; i += 1) {
      manyRules.push(makeRule({ id: `kw-${i}`, pattern: `kw${i}end` }));
    }

    const matcher = compileMatcher(manyRules);
    expect(matcher.regexRuleCount).toBe(MAX_REGEX_RULES);
    expect(matcher.plainRuleCount + matcher.regexRuleCount).toBe(MAX_RULES);
  });

  it('evaluates a 10 KB post against 1,000 plain rules in under 2 ms', () => {
    const rules: MuteRule[] = [];
    for (let i = 0; i < MAX_RULES; i += 1) {
      rules.push(
        makeRule({
          id: `rule-${i}`,
          pattern: `mutedtoken${i}z`,
          matchWholeWord: i % 2 === 0,
        }),
      );
    }

    const matcher = compileMatcher(rules);
    expect(matcher.plainRuleCount).toBe(MAX_RULES);

    const post10Kb = 'lorem ipsum dolor sit amet '.repeat(380);
    expect(post10Kb.length).toBeGreaterThan(10_000);
    expect(matcher.match(post10Kb, 'home')).toBeNull();
    expect(matcher.match(`${post10Kb} mutedtoken999z`, 'home')).toEqual({
      ruleId: 'rule-999',
      pattern: 'mutedtoken999z',
    });

    const normalizedPost = normalizeText(post10Kb);
    for (let w = 0; w < 20; w += 1) {
      matcher.matchNormalized(normalizedPost, 'home');
    }

    const timingsMs: number[] = [];
    for (let run = 0; run < 50; run += 1) {
      const start = performance.now();
      matcher.matchNormalized(normalizedPost, 'home');
      timingsMs.push(performance.now() - start);
    }
    timingsMs.sort((a, b) => a - b);
    const medianMs = timingsMs[Math.floor(timingsMs.length / 2)] ?? 0;
    expect(medianMs).toBeLessThan(2);
  });
});
