import { describe, expect, it } from 'vitest';
import {
  calendarWeeks, formatMoney, groupByDay, installments, monthName, monthProgress, parseAmount, perDayLeft, quietDays, roughMoney, shiftMonth, toCsv,
} from './finance';
import { story } from './story';

describe('amounts', () => {
  it('reads what people actually type', () => {
    expect(parseAmount('25,90')).toBe(2590);
    expect(parseAmount('25.90')).toBe(2590);
    expect(parseAmount('R$ 1.234,56')).toBe(123456);
    expect(parseAmount('1,234.56')).toBe(123456);
    expect(parseAmount('1.500')).toBe(150000);
    expect(parseAmount('1,500')).toBe(150000);
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1,2,3')).toBeNull();
    expect(parseAmount('10.999')).toBe(1099900); // a thousands dot, not three decimals
  });

  it('adds up a bill typed in parts', () => {
    expect(parseAmount('35 + 12,50')).toBe(4750);
    expect(parseAmount('R$ 1.200 + 89,90 + 10')).toBe(129990);
    // one bad part and the whole thing isn't a number
    expect(parseAmount('35 + abc')).toBeNull();
    expect(parseAmount('35 +')).toBeNull();
    expect(parseAmount('+')).toBeNull();
  });

  it('writes reais', () => {
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
    expect(roughMoney(17433).replace(/\s/g, ' ')).toBe('R$ 174');
  });
});

describe('months and days', () => {
  it('moves between months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthName('2026-10')).toBe('October');
  });

  it('builds the calendar with Monday first', () => {
    const weeks = calendarWeeks('2026-10'); // October 1st 2026 is a Thursday
    expect(weeks[0]).toEqual([null, null, null, '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });

  it('knows how far into the month today is', () => {
    expect(monthProgress('2026-10', '2026-11-02')).toBe(1);
    expect(monthProgress('2026-12', '2026-11-02')).toBe(0);
    expect(monthProgress('2026-11', '2026-11-15')).toBe(0.5);
  });

  it('splits what is left of a budget over the days to go', () => {
    // R$ 460 left on Oct 12th: 20 days counting today
    expect(perDayLeft(100000, 54000, '2026-10', '2026-10-12')).toEqual({ cents: 2300, days: 20 });
    // the last day gets all of it
    expect(perDayLeft(100000, 99000, '2026-10', '2026-10-31')).toEqual({ cents: 1000, days: 1 });
    expect(perDayLeft(100000, 100000, '2026-10', '2026-10-12')).toBeNull();
    expect(perDayLeft(100000, 54000, '2026-09', '2026-10-12')).toBeNull();
  });

  it('groups entries by day with what went out and came in', () => {
    const groups = groupByDay([
      { id: 3, day: '2026-10-08', kind: 'expense', amount_cents: 2000 },
      { id: 2, day: '2026-10-08', kind: 'income', amount_cents: 5000 },
      { id: 1, day: '2026-10-02', kind: 'expense', amount_cents: 100 },
    ]);
    expect(groups.map((g) => [g.day, g.spent, g.earned])).toEqual([['2026-10-08', 2000, 5000], ['2026-10-02', 100, 0]]);
  });

  it('exports a CSV that Excel reads', () => {
    const csv = toCsv([{ day: '2026-10-08', description: 'Pizza "big"', category_id: 1, kind: 'expense', amount_cents: 8900 }], () => 'Food');
    expect(csv.split('\n')[1]).toBe('2026-10-08,"Pizza ""big""","Food",Expense,-89.00');
  });
});

describe('the month in words', () => {
  const base = {
    month: '2026-10', income: 500000, expenses: 261280, balance: 238720, per_day: 8428,
    previous: { income: 500000, expenses: 291280 }, categories: [],
  };
  const plain = (lines) => lines.join(' ').replace(/\s/g, ' ');

  it('tells a past month with the comparison', () => {
    expect(plain(story(base, '2026-11-06'))).toBe(
      'In October you spent R$ 2.613, about R$ 84 a day. That\'s R$ 300 less than September. ' +
      'Of the R$ 5.000 that came in, R$ 2.387 was kept.');
  });

  it("doesn't compare a month still going with a whole one", () => {
    const text = plain(story(base, '2026-10-10'));
    expect(text).toContain('So far in October');
    expect(text).toContain('September ended at R$ 2.913.');
    expect(text).toContain('is still here');
    // on the 10th it's too early to say where the month is going
    expect(text).not.toContain('At this pace');
  });

  it('says where a month still going is heading', () => {
    // R$ 2.613 by the 20th of 31 days is about R$ 4.050 by the end
    expect(plain(story(base, '2026-10-20'))).toContain('At this pace it ends near R$ 4.050, more than September.');
    expect(plain(story({ ...base, expenses: 150000 }, '2026-10-20'))).toContain('ends near R$ 2.325, less than September.');
    // close to the month before, so no comparison
    expect(plain(story({ ...base, expenses: 190000 }, '2026-10-20'))).toContain('At this pace it ends near R$ 2.945. Of');
  });

  it('says when more went out than came in, and which budget slipped', () => {
    const d = {
      ...base, income: 100000, balance: -161280,
      categories: [{ name: 'Food', spent: 90000, budget_cents: 80000 }, { name: 'Fun', spent: 1000, budget_cents: 20000 }],
    };
    const text = plain(story(d, '2026-11-06'));
    expect(text).toContain('More went out than came in: R$ 1.613 short.');
    expect(text).toContain('Food went R$ 100 over its budget.');
  });

  it('says which category took the biggest part, when one stands out', () => {
    const d = (categories) => plain(story({ ...base, categories }, '2026-11-06'));
    expect(d([{ name: 'Housing', spent: 150000 }, { name: 'Food', spent: 80000 }, { name: 'Fun', spent: 31280 }]))
      .toContain('than September. Housing took the biggest part, 57%. Of the');
    // spread out, or a single category: nothing to say
    expect(d([{ name: 'A', spent: 70000 }, { name: 'B', spent: 65000 }, { name: 'C', spent: 64000 }, { name: 'D', spent: 62280 }]))
      .not.toContain('biggest part');
    expect(d([{ name: 'Food', spent: 261280 }])).not.toContain('biggest part');
    // a budget with nothing spent isn't a category that took anything
    expect(d([{ name: 'Food', spent: 0, budget_cents: 50000 }])).not.toContain('biggest part');
  });

  it('says which category went furthest above its usual', () => {
    const d = (categories, day = '2026-11-06') => plain(story({ ...base, categories }, day));
    const food = { name: 'Food', spent: 90000, usual: 58000 };
    const fun = { name: 'Fun', spent: 30000, usual: 10000 };
    expect(d([food, fun])).toContain('Food took R$ 320 more than in a usual month. Of the');
    expect(d([food, fun])).not.toContain('Fun took');
    expect(d([food], '2026-10-10')).toContain('Food already took R$ 320 more than in a usual month.');
    // a small category, a small change, or no usual to compare with
    for (const c of [{ spent: 4000, usual: 1000 }, { spent: 70000, usual: 60000 }, { spent: 90000, usual: null }]) {
      expect(d([{ name: 'Food', ...c }])).not.toContain('usual month');
    }
  });

  it('an empty month is just that', () => {
    const d = { ...base, income: 0, expenses: 0, balance: 0 };
    expect(story(d, '2026-10-02')).toEqual(['Nothing written down for October yet.']);
    expect(story({ ...d, month: '2026-12' }, '2026-10-02')).toEqual(["December hasn't started yet."]);
  });
});

describe('days without spending', () => {
  const spent = { '2026-10-01': 180000, '2026-10-02': 2500, '2026-10-06': 4000, '2026-10-07': 900 };

  it('counts them up to today in the month going on, with the longest run', () => {
    // 3, 4, 5 and 8, 9, 10
    expect(quietDays('2026-10', spent, '2026-10-10')).toEqual({ count: 6, longest: 3, of: 10 });
    expect(quietDays('2026-10', spent, '2026-10-01')).toEqual({ count: 0, longest: 0, of: 1 });
  });

  it('takes the whole of a month that is over, and nothing from one that has not started', () => {
    expect(quietDays('2026-10', spent, '2026-11-15')).toEqual({ count: 27, longest: 24, of: 31 });
    expect(quietDays('2026-12', spent, '2026-11-15')).toBeNull();
  });
});

describe('installments', () => {
  const tv = { kind: 'expense', category_id: 3, amount_cents: 100000, description: 'TV', day: '2026-12-18' };

  it('puts one part in each month, on the same day', () => {
    const parts = installments(tv, 3);
    expect(parts.map((p) => p.day)).toEqual(['2026-12-18', '2027-01-18', '2027-02-18']);
    expect(parts.map((p) => p.description)).toEqual(['TV (1/3)', 'TV (2/3)', 'TV (3/3)']);
    expect(parts.every((p) => p.category_id === 3 && p.kind === 'expense')).toBe(true);
  });

  it('the parts always add up to what was paid', () => {
    // R$ 1.000 in 3 doesn't split evenly: the odd cent goes on the first part
    expect(installments(tv, 3).map((p) => p.amount_cents)).toEqual([33334, 33333, 33333]);
    expect(installments({ ...tv, amount_cents: 1001 }, 4).map((p) => p.amount_cents)).toEqual([251, 250, 250, 250]);
  });

  it('a 31st lands on the last day of a shorter month', () => {
    const days = installments({ ...tv, day: '2027-01-31' }, 4).map((p) => p.day);
    expect(days).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('keeps the description inside the 120 characters', () => {
    const long = installments({ ...tv, description: 'x'.repeat(120) }, 12);
    expect(long[11].description).toHaveLength(120);
    expect(long[11].description.endsWith(' (12/12)')).toBe(true);
  });
});
