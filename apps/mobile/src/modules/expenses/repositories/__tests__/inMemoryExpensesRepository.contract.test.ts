import { runExpensesRepositoryContractTests } from '../expenses.repository.contract';
import { createInMemoryExpensesRepository } from '../inMemoryExpensesRepository';

runExpensesRepositoryContractTests('InMemoryExpensesRepository', async () => ({
  repo: createInMemoryExpensesRepository(),
  ownerUid: 'owner-uid-1',
  otherOwnerUid: 'owner-uid-2',
}));
