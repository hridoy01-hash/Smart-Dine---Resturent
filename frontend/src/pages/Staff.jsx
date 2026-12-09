// Staff dashboard: only orders. No phone numbers, no prices, no menu, no staff list.

import OrdersBoard from "../components/OrdersBoard.jsx";
import StaffHeader from "../components/StaffHeader.jsx";
import LiveNotifier from "../components/LiveNotifier.jsx";

export default function Staff() {
  return (
    <>
      <StaffHeader />
      <LiveNotifier role="staff" />
      <main className="container">
        <OrdersBoard storageKey="staffOrders" />
      </main>
    </>
  );
}
