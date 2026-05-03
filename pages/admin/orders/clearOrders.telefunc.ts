import { assertAdminAccess } from "../../../modules/auth/service";
import { clearAllOrders } from "../../../modules/order/service";

export async function onClearOrders() {
  assertAdminAccess();
  return clearAllOrders();
}
