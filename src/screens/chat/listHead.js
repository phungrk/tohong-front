// T-329: true khi danh sách có hàng và 5 hàng đầu (ít hơn thì mọi hàng) đều vượt dự toán.
// Chỉ xét 5 hàng đầu: "Xem thêm" lộ ra nơi vừa dự toán ở hàng 6+ không đổi kết quả.
export function topAllOver(vendors) {
  return !!vendors?.length && vendors.slice(0, 5).every((v) => v.over);
}
