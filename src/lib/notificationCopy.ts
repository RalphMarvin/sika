import { CURRENCY_SYMBOL } from '../config.ts';
import type { MonthKey } from '../models/index.ts';
import { formatMinorMoney } from './money.ts';
import type { MonthEvaluation } from './monthResult.ts';
import { formatMonthName, nextMonthKey } from './months.ts';

export interface NotificationCopy {
  title: string;
  body: string;
}

/**
 * Builds warm, encouraging notification copy for a month-end evaluation.
 * Returns `null` when the month is `skipped`.
 */
export function buildMonthResultNotificationCopy(
  monthKey: MonthKey,
  evaluation: MonthEvaluation,
  currency: string = CURRENCY_SYMBOL,
): NotificationCopy | null {
  if (evaluation.status === 'skipped') {
    return null;
  }

  const monthName = formatMonthName(monthKey);
  const nextMonthName = formatMonthName(nextMonthKey(monthKey));
  const used = formatMinorMoney(evaluation.used, currency);
  const budget = formatMinorMoney(evaluation.budget, currency);
  const diff = formatMinorMoney(evaluation.difference, currency);

  if (evaluation.status === 'within') {
    if (evaluation.difference === 0) {
      return {
        title: 'You stayed within budget! 🎉',
        body: `You spent ${used} of your ${budget} ${monthName} budget — right on target. Great discipline. Keep it going in ${nextMonthName}!`,
      };
    }
    return {
      title: 'You stayed within budget! 🎉',
      body: `You spent ${used} of your ${budget} ${monthName} budget, with ${diff} to spare. Great discipline. Keep it going in ${nextMonthName}!`,
    };
  }

  return {
    title: 'Over budget this time',
    body: `You spent ${used} against a ${budget} budget in ${monthName}, which is ${diff} over. No stress: try to stay within your budget in ${nextMonthName}. You've got this.`,
  };
}
