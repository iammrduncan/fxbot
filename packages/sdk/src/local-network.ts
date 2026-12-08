import { lookup as lookupCallback } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";

// This machine, private networks, link-local, and the tailnet's 100.64.0.0/10. An MCP server's URL reaches them only
// when its plugin allows local addresses, and a provider's plain http reaches nothing else.
const local = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]] as const)
  local.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10]] as const) local.addSubnet(net, bits, "ipv6");
export const isLocal = (address: string) => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  return mapped ? local.check(mapped, "ipv4") : local.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
};

// A lookup for undici's connector that refuses a name when any address it resolves to fails `allowed`, so a check made
// before can't be dodged by DNS answering differently when the connection is made.
export function lookupWhere(allowed: (address: string) => boolean, refusal: (hostname: string) => string): LookupFunction {
  return (hostname, options, callback) => {
    lookupCallback(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, []);
      if (!addresses.every((a) => allowed(a.address))) return callback(Object.assign(new Error(refusal(hostname)), { status: 400 }), []);
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}
