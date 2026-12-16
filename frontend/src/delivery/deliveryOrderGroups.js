export const ORDER_SECTIONS = [
  { key: "new", statuses: ["requested"] },
  { key: "accepted", statuses: ["accepted", "courier_arriving"] },
  { key: "progress", statuses: ["picked_up", "in_transit", "delivering"] },
  { key: "completed", statuses: ["delivered"] },
  { key: "cancelled", statuses: ["cancelled", "delivery_exception"] },
  { key: "history", statuses: ["delivered", "cancelled", "delivery_exception"] },
];

export function ordersForSection(orders, sectionKey) {
  const section = ORDER_SECTIONS.find((item) => item.key === sectionKey) || ORDER_SECTIONS[0];
  return (orders || []).filter((order) => section.statuses.includes(order.status));
}

export function filterOrders(orders, query, category) {
  const text = String(query || "").trim().toLowerCase();
  return (orders || []).filter((order) => {
    if (category && category !== "all" && order.service_category !== category) return false;
    if (!text) return true;
    const haystack = [
      order.id,
      order.pickup,
      order.destination,
      order.service_category,
      order.package_type,
      order.customer_notes,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(text);
  });
}
