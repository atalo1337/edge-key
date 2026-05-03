import { registerUser } from "../../modules/auth/service";

export async function onRegisterUser(input: { username: string; email: string; password: string }) {
  return registerUser(input);
}
