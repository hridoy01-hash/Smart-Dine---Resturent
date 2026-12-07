// Staff dashboard: only orders. No phone numbers, no prices, no menu, no staff list.

import OrdersBoard from "../components/OrdersBoard.jsx";
import StaffHeader from "../components/StaffHeader.jsx";

export default function Staff() {
  return (
    <>
      <StaffHeader />
      <main className="container">
        <OrdersBoard storageKey="staffOrders" />
      </main>
    </>
  );
}
