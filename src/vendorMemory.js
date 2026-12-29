// Vendor đã lưu giữ trong bộ nhớ trang, chỉ khi trình duyệt không cho ghi xuống máy (T-354).
// Theo từng cặp đôi; đăng xuất thì xoá hết (signout.js).
const kept = new Map();
export const recallSaved = (coupleId) => kept.get(coupleId);
export const keepSaved = (coupleId, saved) => { kept.set(coupleId, saved); };
export const forgetSaved = (coupleId) => { kept.delete(coupleId); };
export const allSaved = () => [...kept];
export const resetSaved = () => { kept.clear(); };
