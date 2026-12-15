import { toMinor } from '@/lib/money';
import { currentMonthKey, previousMonthKey } from '@/lib/months';
import type { BudgetCategory } from '@/models';
import { getServiceContainer } from '@/services';

interface SampleItemSpec {
  key: string;
  name: string;
  category: BudgetCategory;
  budgetedMajor: number;
  isEstimate: boolean;
  note?: string;
  boughtPrevMajor?: number;
  boughtCurrentMajor?: number;
}

const SAMPLE_ITEMS: readonly SampleItemSpec[] = [
  {
    key: 'rice',
    name: 'Rice 5kg',
    category: 'food',
    budgetedMajor: 420,
    isEstimate: false,
    note: 'Perfumed long-grain bag',
    boughtPrevMajor: 410,
    boughtCurrentMajor: 420,
  },
  {
    key: 'oil',
    name: 'Cooking oil 2L',
    category: 'food',
    budgetedMajor: 185.5,
    isEstimate: true,
    note: 'Sunflower or vegetable oil',
    boughtPrevMajor: 180,
    boughtCurrentMajor: 192,
  },
  {
    key: 'tomatoes',
    name: 'Tomatoes & onions',
    category: 'food',
    budgetedMajor: 140,
    isEstimate: true,
    note: 'Weekly market basket',
    boughtPrevMajor: 145,
    boughtCurrentMajor: 135,
  },
  {
    key: 'chicken',
    name: 'Chicken (3kg)',
    category: 'food',
    budgetedMajor: 360,
    isEstimate: true,
    boughtPrevMajor: 345,
  },
  {
    key: 'detergent',
    name: 'Laundry detergent',
    category: 'household',
    budgetedMajor: 115,
    isEstimate: false,
    boughtPrevMajor: 115,
    boughtCurrentMajor: 115,
  },
  {
    key: 'toilet-roll',
    name: 'Toilet roll 12-pack',
    category: 'household',
    budgetedMajor: 95,
    isEstimate: false,
    boughtPrevMajor: 95,
  },
  {
    key: 'dishwash',
    name: 'Dishwashing liquid',
    category: 'household',
    budgetedMajor: 65,
    isEstimate: true,
  },
  {
    key: 'data',
    name: 'Data bundle',
    category: 'utilities',
    budgetedMajor: 350,
    isEstimate: false,
    note: 'Monthly fiber + mobile top-up',
    boughtPrevMajor: 350,
    boughtCurrentMajor: 350,
  },
  {
    key: 'electricity',
    name: 'Electricity token',
    category: 'utilities',
    budgetedMajor: 620,
    isEstimate: true,
    note: 'Prepaid meter',
    boughtPrevMajor: 610,
    boughtCurrentMajor: 595.4,
  },
  {
    key: 'water',
    name: 'Water bill',
    category: 'utilities',
    budgetedMajor: 160,
    isEstimate: false,
    boughtPrevMajor: 160,
  },
  {
    key: 'transport',
    name: 'Transport top-up',
    category: 'transport',
    budgetedMajor: 480,
    isEstimate: true,
    note: 'Commute card & rides',
    boughtPrevMajor: 465,
    boughtCurrentMajor: 270,
  },
  {
    key: 'vitamins',
    name: 'Vitamins & pharmacy',
    category: 'health',
    budgetedMajor: 210,
    isEstimate: false,
    boughtPrevMajor: 210,
  },
  {
    key: 'savings',
    name: 'Savings contribution',
    category: 'savings',
    budgetedMajor: 850,
    isEstimate: false,
    note: 'Emergency fund transfer',
    boughtPrevMajor: 850,
    boughtCurrentMajor: 850,
  },
  {
    key: 'grooming',
    name: 'Haircut & grooming',
    category: 'other',
    budgetedMajor: 120,
    isEstimate: true,
  },
];

export interface SeedSampleResult {
  previousMonth: string;
  currentMonth: string;
  itemsCreated: number;
}

/**
 * Dev-only helper that populates the signed-in user's Firestore account with
 * realistic two-month sample data through BudgetService and ItemService.
 */
export async function seedSampleDataForUser(uid: string): Promise<SeedSampleResult> {
  if (!__DEV__) {
    throw new Error('Sample data seeding is only available in development builds.');
  }

  const { services } = getServiceContainer();
  const current = currentMonthKey();
  const previous = previousMonthKey(current);

  await services.budget.createOrUpdateMonthBudget(uid, previous, toMinor(4200));
  await services.budget.createOrUpdateMonthBudget(uid, current, toMinor(4500));

  let itemsCreated = 0;
  for (const spec of SAMPLE_ITEMS) {
    const created = await services.item.addItem(uid, previous, {
      name: spec.name,
      category: spec.category,
      budgetedAmount: toMinor(spec.budgetedMajor),
      isEstimate: spec.isEstimate,
      note: spec.note,
    });
    itemsCreated += 1;

    if (spec.boughtPrevMajor !== undefined) {
      await services.item.markPurchased(
        uid,
        created.id,
        previous,
        toMinor(spec.boughtPrevMajor),
      );
    }
    if (spec.boughtCurrentMajor !== undefined) {
      await services.item.markPurchased(
        uid,
        created.id,
        current,
        toMinor(spec.boughtCurrentMajor),
      );
    }
  }

  return { previousMonth: previous, currentMonth: current, itemsCreated };
}
