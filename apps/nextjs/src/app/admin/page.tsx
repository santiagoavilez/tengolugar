import { AdminContainer } from "./_components/admin-container";

export default function AdminPage() {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-extrabold">Cuentas</h1>
      <AdminContainer />
    </main>
  );
}
