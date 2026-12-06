import {
  type ExpensesRepository,
  firestoreExpensesRepository,
} from '@/modules/expenses/repositories';

/**
 * Single composition root binding Phase 1 (Firestore) vs Phase 2 (HTTP) repository adapters (ADR-0002).
 * Swapping backends touches only this file.
 */
export interface AppRepositories {
  expenses: ExpensesRepository;
}

export const repositories: AppRepositories = {
  expenses: firestoreExpensesRepository,
};
