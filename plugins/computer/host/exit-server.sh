#!/bin/bash
# A WireGuard exit for fxbot's computers, on a VM of your own, such as a small DigitalOcean droplet: Debian or Ubuntu, as
# root. The first run sets the VM up; each run adds a client and prints its WireGuard file, which goes to fxbot's machine:
#   sudo fxbot computer exit wireguard <file>
# Clients reach the internet through it, and not the VM's own services, its private networks, or its cloud's metadata.
#
#   sudo bash exit-server.sh
#   --port <udp port>     the port it listens on, on the first run: 51820
#   --endpoint <address>  the address clients reach it at, when it isn't the one on its default route's interface
set -euo pipefail

port=51820 endpoint=""
while [ $# -gt 0 ]; do
  case $1 in
    --port | --endpoint) [ $# -ge 2 ] || { echo "exit-server.sh: $1 needs a value" >&2; exit 2; } ;;&
    --port) port=$2 && shift 2 ;;
    --endpoint) endpoint=$2 && shift 2 ;;
    *) echo "exit-server.sh: unknown option $1" >&2 && exit 2 ;;
  esac
done
die() { echo "exit-server.sh: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run it as root: sudo bash $0"
command -v apt-get >/dev/null && command -v systemctl >/dev/null || die "it's for Debian or Ubuntu, with systemd"
[[ $port =~ ^[0-9]{1,5}$ ]] || die "--port must be a number"

conf=/etc/wireguard/fxbot.conf
rules=/etc/wireguard/fxbot.nft
net=10.77.0
uplink=$(ip -4 route show default | awk '{ for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit } }')
[ -n "$uplink" ] || die "this VM has no default route"

if ! command -v wg >/dev/null || ! command -v nft >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends wireguard-tools nftables iproute2 >/dev/null
fi

if [ -z "$endpoint" ]; then
  endpoint=$(ip -4 -o addr show dev "$uplink" scope global | awk '{ sub(/\/.*/, "", $4); print $4; exit }')
  case $endpoint in
    10.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].* | 192.168.* | 100.6[4-9].* | 100.[7-9][0-9].* | 100.1[01][0-9].* | 100.12[0-7].* | "")
      die "this VM's address, ${endpoint:-none}, isn't one the internet reaches. Name its public one: --endpoint <address>" ;;
  esac
fi

if [ ! -f "$conf" ]; then
  if ip -4 route show | grep -q "^$net\."; then die "$net.0/24 is one of this VM's networks already"; fi
  umask 077
  mkdir -p /etc/wireguard
  # Out through the default route's interface only, to the internet only: no private network, such as DigitalOcean's
  # VPC, no link-local address, such as its metadata at 169.254.169.254, and no shared one. Nothing of the VM's own
  # answers a client but its replies, and nothing new goes in to a client. IPv6 goes into the tunnel and stops here.
  cat >"$rules" <<EOF
table inet fxbot_exit
delete table inet fxbot_exit
table inet fxbot_exit {
  chain forward {
    type filter hook forward priority 0; policy accept;
    iifname "fxbot" oifname != "$uplink" jump refuse
    iifname "fxbot" meta nfproto ipv6 jump refuse
    iifname "fxbot" ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 } jump refuse
    oifname "fxbot" ct state established,related accept
    oifname "fxbot" jump refuse
  }
  chain input {
    type filter hook input priority 0; policy accept;
    iifname "fxbot" ct state established,related accept
    iifname "fxbot" jump refuse
  }
  chain postrouting {
    type nat hook postrouting priority 100;
    ip saddr $net.0/24 oifname "$uplink" masquerade
  }
  chain refuse {
    meta l4proto tcp reject with tcp reset
    reject with icmpx admin-prohibited
  }
}
EOF
  cat >"$conf" <<EOF
# Written by fxbot's exit-server.sh: a WireGuard exit for fxbot's computers. Each [Peer] is one fxbot machine.
[Interface]
Address = $net.1/24
ListenPort = $port
PrivateKey = $(wg genkey)
PostUp = nft -f $rules
PostDown = nft delete table inet fxbot_exit
EOF
  echo "net.ipv4.ip_forward = 1" >/etc/sysctl.d/99-fxbot-exit.conf
  sysctl -q -p /etc/sysctl.d/99-fxbot-exit.conf
  # ufw, where it's on, refuses what isn't allowed, forwarding too.
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
    ufw allow "$port/udp" >/dev/null
    ufw route allow in on fxbot out on "$uplink" >/dev/null
  fi
  systemctl enable --now wg-quick@fxbot >/dev/null 2>&1 || die "WireGuard didn't start: journalctl -u wg-quick@fxbot"
  echo "This VM is a WireGuard exit for fxbot's computers, on UDP $port." >&2
fi

port=$(awk -F' *= *' 'tolower($1) == "listenport" { print $2 }' "$conf")
# The next address: the first one no client has.
taken=$(awk -F' *= *' 'tolower($1) == "allowedips" { print $2 }' "$conf")
host=""
for n in $(seq 2 254); do
  grep -qxF "$net.$n/32" <<<"$taken" || { host=$n && break; }
done
[ -n "$host" ] || die "it has 253 clients, which is all $net.0/24 holds"
umask 077
key=$(wg genkey)
shared=$(wg genpsk)
public=$(wg pubkey <<<"$key")
cat >>"$conf" <<EOF

[Peer]
# fxbot client $host, added $(date -u +%Y-%m-%d)
PublicKey = $public
PresharedKey = $shared
AllowedIPs = $net.$host/32
EOF
wg set fxbot peer "$public" preshared-key <(echo "$shared") allowed-ips "$net.$host/32"
client=/root/fxbot-exit-$host.conf
cat >"$client" <<EOF
[Interface]
PrivateKey = $key
Address = $net.$host/32
DNS = 9.9.9.9, 149.112.112.112

[Peer]
PublicKey = $(wg show fxbot public-key)
PresharedKey = $shared
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = $endpoint:$port
PersistentKeepalive = 25
EOF
echo "Client $host's WireGuard file is $client. Copy it to fxbot's machine, then run there: sudo fxbot computer exit wireguard <file>" >&2
echo "Where the VM's cloud has a firewall of its own, such as DigitalOcean's, let UDP $port in." >&2
cat "$client"
