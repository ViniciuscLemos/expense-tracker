import { monthName, monthOf, monthProgress, roughMoney, shiftMonth } from './finance';

// The month in a few plain sentences, the way you'd tell someone, instead of three boxes
// with numbers. `d` is what GET /api/dashboard returns.
export function story(d, todayIso) {
  const name = monthName(d.month);
  const before = monthName(shiftMonth(d.month, -1));
  const current = monthOf(todayIso) === d.month;
  const future = monthOf(todayIso) < d.month;
  const lines = [];

  if (!d.expenses && !d.income) {
    lines.push(future ? `${name} hasn't started yet.` : `Nothing written down for ${name}${current ? ' yet' : ''}.`);
    return lines;
  }

  if (d.expenses) {
    const perDay = d.per_day ? `, about ${roughMoney(d.per_day)} a day` : '';
    lines.push(current
      ? `So far in ${name} you've spent ${roughMoney(d.expenses)}${perDay}.`
      : `In ${name} you spent ${roughMoney(d.expenses)}${perDay}.`);
  }

  // a month still going isn't compared with a whole one: on the 5th it would always look cheaper
  if (d.previous.expenses && d.expenses) {
    if (current) {
      lines.push(`${before} ended at ${roughMoney(d.previous.expenses)}.`);
      // where the month is heading. Only from about the middle on: early in the month one big
      // grocery run (or the rent) would make the guess several times too high
      const progress = monthProgress(d.month, todayIso);
      if (progress >= 0.4 && progress < 1) {
        const ending = Math.round(d.expenses / progress);
        const versus = ending > d.previous.expenses * 1.05 ? `, more than ${before}`
          : ending < d.previous.expenses * 0.95 ? `, less than ${before}` : '';
        lines.push(`At this pace it ends near ${roughMoney(ending)}${versus}.`);
      }
    } else {
      const diff = d.expenses - d.previous.expenses;
      if (Math.abs(diff) < d.previous.expenses * 0.02) lines.push(`About the same as ${before}.`);
      else lines.push(`That's ${roughMoney(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than ${before}.`);
    }
  }

  // where most of it went. Only when one category stands out: with spending spread evenly,
  // "Food took 22%" says nothing anyone can act on
  const spent = d.categories.filter((c) => c.spent > 0);
  if (d.expenses && spent.length > 1) {
    const top = spent.reduce((a, b) => (b.spent > a.spent ? b : a));
    const share = Math.round((100 * top.spent) / d.expenses);
    if (share >= 30) lines.push(`${top.name} took the biggest part, ${share}%.`);
  }

  // the category furthest above its own usual (the average of the three months before). Both a
  // share and an amount have to be big: 40% more of a R$ 20 category isn't news
  const above = spent
    .filter((c) => c.usual && c.spent >= c.usual * 1.3 && c.spent - c.usual >= 5000)
    .sort((a, b) => (b.spent - b.usual) - (a.spent - a.usual))[0];
  if (above) {
    lines.push(`${above.name} ${current ? 'already ' : ''}took ${roughMoney(above.spent - above.usual)} more than in a usual month.`);
  }

  if (d.income) {
    if (d.balance >= 0) {
      lines.push(`Of the ${roughMoney(d.income)} that came in, ${roughMoney(d.balance)} ${current ? 'is still here' : 'was kept'}.`);
    } else {
      lines.push(`More went out than came in: ${roughMoney(-d.balance)} short.`);
    }
  }

  const budgeted = d.categories.filter((c) => c.budget_cents);
  const over = budgeted.filter((c) => c.spent > c.budget_cents).sort((a, b) => (b.spent - b.budget_cents) - (a.spent - a.budget_cents));
  if (over.length === 1) {
    lines.push(`${over[0].name} went ${roughMoney(over[0].spent - over[0].budget_cents)} over its budget.`);
  } else if (over.length > 1) {
    lines.push(`${over.length} budgets went over, ${over[0].name} by the most (${roughMoney(over[0].spent - over[0].budget_cents)}).`);
  } else if (budgeted.length) {
    lines.push(current ? 'Every budget is holding so far.' : 'Every budget held.');
  }

  return lines;
}
