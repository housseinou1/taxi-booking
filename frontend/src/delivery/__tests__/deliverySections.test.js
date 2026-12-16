import { filterOrders, ordersForSection } from "../deliveryOrderGroups";
import { formatMru, sectionCopy, sectionCopyKeys, statusLabel } from "../deliverySectionCopy";

test("orders, earnings, wallet and profile copy stays aligned in English, French and Arabic", () => {
  const keys = sectionCopyKeys();
  expect(Object.keys(sectionCopy("fr"))).toEqual(keys);
  expect(Object.keys(sectionCopy("ar"))).toEqual(keys);
  expect(sectionCopy("fr").orders).toBe("Commandes");
  expect(sectionCopy("ar").wallet).toBe("المحفظة");
  expect(sectionCopy("ar").profile).toBe("الملف الشخصي");
});

test("money stays with its currency", () => {
  expect(formatMru(1011.68)).toContain("MRU");
  expect(formatMru(1011.68)).toContain("1");
});

test("order sections use the stored status", () => {
  const orders = [
    { id: 1, status: "requested", service_category: "food", pickup: "Ksar" },
    { id: 2, status: "delivered", service_category: "package", pickup: "Tevragh" },
    { id: 3, status: "cancelled", service_category: "food", pickup: "Dar Naim" },
  ];
  expect(ordersForSection(orders, "new").map((order) => order.id)).toEqual([1]);
  expect(ordersForSection(orders, "history").map((order) => order.id)).toEqual([2, 3]);
  expect(filterOrders(orders, "ksar", "food")).toHaveLength(1);
  expect(statusLabel("fr", "delivered")).toBe("Livrée");
  expect(statusLabel("ar", "cancelled")).toBe("ملغى");
});
