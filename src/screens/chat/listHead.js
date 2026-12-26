// T-329: true khi danh sách có hàng và 5 hàng đầu (ít hơn thì mọi hàng) đều vượt dự toán.
// Chỉ xét 5 hàng đầu: "Xem thêm" lộ ra nơi vừa dự toán ở hàng 6+ không đổi kết quả.
export function topAllOver(vendors) {
  return !!vendors?.length && vendors.slice(0, 5).every((v) => v.over);
}

// T-341: 5 hàng đầu có cả nơi vượt lẫn nơi không vượt => đoạn tóm tắt tách hai nhóm, không gọi chung là phù hợp.
// Trả null khi không lẫn lộn (giữ đoạn tóm tắt của back). Chỉ xét 5 hàng đầu như topAllOver.
export function mixedSummary(vendors) {
  const top = vendors?.slice(0, 5) ?? [];
  const over = top.filter((v) => v.over).length;
  if (!over || over === top.length) return null;
  return `Trong ${top.length} nơi đầu, ${over} nơi vượt dự toán, bạn xem để tham khảo. ${top.length - over} nơi còn lại là gợi ý phù hợp với bạn.`;
}
