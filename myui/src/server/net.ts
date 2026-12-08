/** "::ffff:172.30.32.2" (an IPv4 client seen on a dual-stack socket) -> "172.30.32.2". */
export function plainIp(address: string | undefined): string | undefined {
  return address?.replace(/^::ffff:/i, "");
}
