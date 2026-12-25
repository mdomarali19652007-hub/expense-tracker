import AddTransaction from './add';

/** Opens the shared money form on its Transfer tab (Accounts links here). */
export default function Transfer() {
  return <AddTransaction initialType="transfer" />;
}
