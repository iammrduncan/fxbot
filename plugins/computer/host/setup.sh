#!/bin/bash
# The computer plugin's engine, set up once on the machine, as root. A user of its own runs a container engine rootless:
# podman 4.9 or newer where the distribution has it, beside whichever engine fxbot itself runs on, or else the machine's
# own Docker, where its packages run it rootless. Its socket is where fxbot reaches it; its cpu, memory, and pids are
# delegated so limits hold; and a firewall keeps its computers to the internet. Safe to run again.
#
#   sudo bash setup.sh                 a release install in /opt/fxbot: the app gets the socket's folder
#   sudo bash setup.sh --user <login>  a checkout run by <login>, who joins the user's group to reach the socket
#   --engine podman|docker             this engine, in place of the one it would pick
#   --name <user>                      another user than fxbot-computer, for checks beside a real install
#   --install <folder>                 another release install than /opt/fxbot, for checks
#   --remove                           takes it all away: the user, its computers and files, the firewall, its compose file
#
# Once it's set up, where the computers reach the internet from, which the machine holds, out of their reach:
#   --exit wireguard --config <file>   through WireGuard, from a WireGuard file: a VM's of your own, Mullvad's, a VPN's
#   --exit tailscale --exit-node <node> [--login-server <url>]   through a Tailscale exit node, as a node of their own
#   --exit isolated                    from a network of their own, straight out through this machine's connection
#   --exit off                         through this machine's network, as before
#   --exit show                        which, and from what address
#   --dns <address>[,<address>]        with an exit, the DNS the computers use, in place of the file's or Cloudflare's
set -euo pipefail

name=fxbot-computer engine="" login="" install=/opt/fxbot remove="" way="" config="" node="" server="" dns=""
while [ $# -gt 0 ]; do
  case $1 in
    --name | --engine | --user | --install | --exit | --config | --exit-node | --login-server | --dns)
      [ $# -ge 2 ] || { echo "setup.sh: $1 needs a value" >&2; exit 2; } ;;&
    --name) name=$2 && shift 2 ;;
    --engine) engine=$2 && shift 2 ;;
    --user) login=$2 && shift 2 ;;
    --install) install=$2 && shift 2 ;;
    --remove) remove=1 && shift ;;
    --exit) way=$2 && shift 2 ;;
    --config) config=$2 && shift 2 ;;
    --exit-node) node=$2 && shift 2 ;;
    --login-server) server=$2 && shift 2 ;;
    --dns) dns=$2 && shift 2 ;;
    *) echo "setup.sh: unknown option $1" >&2 && exit 2 ;;
  esac
done
die() { echo "setup.sh: $*" >&2; exit 1; }
fix=https://fxbot.sh/docs/how-to/fix-an-install
[ "$(id -u)" = 0 ] || die "run it as root: sudo bash $0"
[[ $name =~ ^[a-z][a-z0-9-]{0,30}$ ]] || die "--name must be a lowercase user name"
pm=""
for p in apt-get zypper dnf pacman; do if command -v "$p" >/dev/null; then pm=${p%-get} && break; fi; done
command -v systemctl >/dev/null && [ -n "$pm" ] || die "it needs systemd, and apt, dnf, zypper, or pacman"

home=/var/lib/$name
run=$home/run
sock=$run/engine.sock
store=$home/.local/share/containers
table=${name//-/_}
rules=/etc/fxbot/$name.nft
refresh=/etc/fxbot/$name-firewall.sh
monitor=/etc/fxbot/$name-firewall-monitor.sh
unit=$name-firewall.service
watch=$name-firewall-watch.service
compose=$install/compose.computer.yaml
override=$install/compose.override.yaml
marker="# Written by the computer plugin's setup.sh for $name."
# A release install, unless --user names a checkout's login.
release=""
[ -z "$login" ] && [ -f "$install/.env" ] && [ -x "$install/fxbot" ] && release=1
selinux=""
if command -v selinuxenabled >/dev/null && selinuxenabled; then selinux=1; fi
as() { runuser -u "$name" -- env XDG_RUNTIME_DIR="/run/user/$uid" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" "$@"; }

# Before 0.8.0 this script wrote compose.override.yaml, which an owner may since have added lines of their own to. It
# takes its own lines out, and the file goes when nothing else is left. It says whether it changed anything.
untangle() {
  grep -qxF "$marker" "$override" 2>/dev/null || return 1
  grep -vxF "$marker" "$override" | grep -vxF "    volumes: [ \"$run:/run/fxbot-computer\" ]" | grep -vxF "    group_add: [ \"${gid:-}\" ]" >"$override.new" || true
  if grep -qvE '^(services:|  fxbot:|[[:space:]]*)$' "$override.new"; then mv "$override.new" "$override"; else rm -f "$override.new" "$override"; fi
}

# ---- The computers' exit: their user's whole systemd, and so the engine, every computer, and the image pulls, runs in a
# network namespace of its own, named for the user, whose only way out is the exit. The machine holds it, so nothing in a
# computer reaches it to turn it off, and when the exit goes down, the computers reach nothing: their traffic never falls
# back to the machine's own connection. See docs/phases/computer-exit-node.md.
exits=/etc/fxbot/$name-exit
exit_unit=$name-exit.service
uplink_unit=$name-uplink.service
tailscale_unit=$name-tailscale.service
tsdir=/var/lib/$name-exit
tssock=/run/$name-exit/tailscaled.sock
ts() { tailscale --socket "$tssock" "$@"; }
dropin_of() { echo "/etc/systemd/system/user@$1.service.d/$name-exit.conf"; }

# The exit taken away. The user's systemd starts again on the machine's network, unless what comes next is another exit,
# which starts it again itself, or the user goes too. A Tailscale node stays signed in when Tailscale comes next.
exit_off() {
  local next=${1:-} uid how
  how=$(cat "$exits/how" 2>/dev/null) || how=""
  uid=$(id -u "$name" 2>/dev/null) || uid=""
  if [ "$how" = tailscale ] && [ "$next" != tailscale ]; then ts logout >/dev/null 2>&1 || true; fi
  systemctl disable --now "$tailscale_unit" "$uplink_unit" >/dev/null 2>&1 || true
  [ -z "$uid" ] || rm -f "$(dropin_of "$uid")"
  systemctl daemon-reload
  systemctl disable --now "$exit_unit" >/dev/null 2>&1 || true
  rm -f "/etc/systemd/system/$exit_unit" "/etc/systemd/system/$uplink_unit" "/etc/systemd/system/$tailscale_unit"
  systemctl daemon-reload
  ip netns delete "$name" 2>/dev/null || true
  rm -rf "$exits" "/etc/netns/$name"
  [ "$next" = tailscale ] || rm -rf "$tsdir"
  if [ -n "$how" ] && [ -n "$uid" ] && [ -z "$next" ]; then systemctl restart "user@$uid.service"; fi
}

if [ -n "$remove" ]; then
  if uid=$(id -u "$name" 2>/dev/null); then
    gid=$(id -g "$name")
    exit_off gone
    as systemctl --user disable --now podman.socket podman.service docker.service >/dev/null 2>&1 || true
    loginctl disable-linger "$name" || true
    systemctl stop "user@$uid.service" 2>/dev/null || true
    pkill -KILL -u "$uid" 2>/dev/null || true
    sleep 1
    userdel "$name" 2>/dev/null || true
    # Its group stays while a checkout's login is in it.
    groupdel "$name" 2>/dev/null || true
    sed -i "/^$name:/d" /etc/subuid /etc/subgid
    # A home that's a disk of its own is emptied, since its folder can't go.
    if mountpoint -q "$home"; then find "$home" -mindepth 1 -delete; else rm -rf "$home"; fi
    rm -f "/etc/systemd/system/user@$uid.service.d/$name.conf"
    rmdir "/etc/systemd/system/user@$uid.service.d" 2>/dev/null || true
  fi
  [ -z "$selinux" ] || semanage fcontext -d -e /var/lib/containers "$store" 2>/dev/null || true
  systemctl disable --now "$watch" "$unit" >/dev/null 2>&1 || true
  nft delete table inet "$table" 2>/dev/null || true
  rm -f "/etc/systemd/system/$unit" "/etc/systemd/system/$watch" "$rules" "$refresh" "$monitor"
  systemctl daemon-reload
  removed=""
  if [ -n "$release" ]; then
    again=""
    if untangle; then again=1 removed=", and its lines in $override"; fi
    if grep -qxF "$marker" "$compose" 2>/dev/null; then rm -f "$compose" && again=1 removed=", and $compose"; fi
    [ -z "$again" ] || "$install/fxbot" up
  fi
  echo "Removed $name: its computers and files, its firewall$removed. The packages stay."
  exit 0
fi

# The package manager's own: whether a package is installed, and the version it offers.
there() {
  case $pm in
    apt) [ "$(dpkg-query -W -f='${Status}' "$1" 2>/dev/null)" = "install ok installed" ] ;;
    pacman) pacman -Q "$1" >/dev/null 2>&1 ;;
    *) rpm -q "$1" >/dev/null 2>&1 ;;
  esac
}
offered() {
  case $pm in
    apt) apt-cache policy "$1" 2>/dev/null | sed -n 's/^ *Candidate: \([0-9]*:\)\{0,1\}\([0-9][0-9.]*\).*/\2/p' || true ;;
    dnf) dnf repoquery -q --latest-limit 1 --qf '%{version}\n' "$1" 2>/dev/null | grep -m 1 . || true ;;
    zypper) zypper --non-interactive info "$1" 2>/dev/null | version || true ;;
    pacman) pacman -Si "$1" 2>/dev/null | version || true ;;
  esac
}
version() { sed -n 's/^Version *: *\([0-9]*:\)\{0,1\}\([0-9][0-9.]*\).*/\2/p' | head -n 1; }
at_least() { [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]; }
# What's missing, each one listed in /etc/fxbot/packages, which uninstall reads. apt alone removes a package to install
# another without asking, so its plan is read first.
install_packages() {
  local want=() p removes
  for p in "$@"; do there "$p" || want+=("$p"); done
  [ ${#want[@]} -gt 0 ] || return 0
  echo "Installing ${want[*]}"
  case $pm in
    apt)
      removes=$(apt-get install -s --no-install-recommends "${want[@]}" 2>/dev/null | sed -n 's/^Remv \([^ ]*\).*/\1/p' | paste -sd' ' -) || true
      [ -z "$removes" ] || die "installing ${want[*]} would remove $removes, so nothing was installed"
      DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "${want[@]}" >/dev/null ;;
    dnf) dnf install -y -q --setopt=install_weak_deps=False "${want[@]}" >/dev/null ;;
    zypper) zypper --non-interactive --quiet install --no-recommends "${want[@]}" >/dev/null ;;
    pacman) pacman -S --needed --noconfirm "${want[@]}" >/dev/null ||
      die "pacman couldn't install ${want[*]}. If its package lists are old, update the system first (sudo pacman -Syu), then run this again: $fix/#old-package-lists-on-arch" ;;
  esac || die "$pm couldn't install ${want[*]}"
  mkdir -p /etc/fxbot
  [ -s /etc/fxbot/packages ] || echo "$pm" >/etc/fxbot/packages
  for p in "${want[@]}"; do
    if there "$p" && ! grep -qxF "$p" /etc/fxbot/packages; then echo "$p" >>/etc/fxbot/packages; fi
  done
}
# The package that runs the installed Docker rootless, when there is one.
docker_rootless() {
  if there docker-ce; then echo docker-ce-rootless-extras
  elif there docker.io && [ -x /usr/share/docker.io/contrib/dockerd-rootless.sh ]; then echo rootlesskit
  elif there moby-engine; then echo moby-engine-rootless-extras
  elif [ "$pm" = zypper ] && there docker; then echo docker-rootless-extras
  fi
}

ipv4() { [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; }
ipv6() { [[ $1 =~ ^[0-9a-fA-F:.]+$ ]] && [[ $1 == *:* ]]; }
# How the computers reach the internet now, and from which address and country, asked of fxbot.sh through the exit.
exit_show() {
  local how trace=""
  how=$(cat "$exits/how" 2>/dev/null) || { echo "The computers reach the internet through this machine's network, with no exit."; return 0; }
  for _ in 1 2 3; do trace=$(ip netns exec "$name" curl -fsS -m 10 https://fxbot.sh/cdn-cgi/trace 2>/dev/null) && break; sleep 2; done
  case $how in
    wireguard)
      echo "The computers reach the internet through WireGuard, to $(ip netns exec "$name" wg show exit0 endpoints 2>/dev/null | awk '{ print $2 }' | paste -sd' ' -)."
      local at
      at=$(ip netns exec "$name" wg show exit0 latest-handshakes 2>/dev/null | awk '{ print $2 }' | sort -n | tail -n 1)
      if [ -n "$at" ] && [ "$at" != 0 ]; then echo "Its last handshake was $(($(date +%s) - at)) seconds ago."; else echo "It has had no handshake yet."; fi ;;
    tailscale) echo "The computers reach the internet through the Tailscale exit node $(cat "$exits/node"), as the node $(ts status --self --peers=false 2>/dev/null | awk 'NR == 1 { print $2 }')." ;;
    isolated) echo "The computers reach the internet from a network of their own, through this machine's connection, with no exit." ;;
  esac
  echo "Their DNS: $(awk '/^nameserver/ { print $2 }' "$exits/resolv.conf" | paste -sd' ' -)."
  if [ -n "$trace" ]; then
    echo "They reach the internet from $(sed -n 's/^ip=//p' <<<"$trace"), in $(sed -n 's/^loc=//p' <<<"$trace")."
  else
    echo "They can't reach the internet now: fxbot.sh didn't answer through the exit."
    return 1
  fi
}

# An exit set: what it needs checked and installed, its files, its units, and the user's systemd started again in it.
exit_set() {
  local uid addrs="" servers="" mtu=1420 six="" out=exit0 tailscaled="" pasta="" bind real a
  uid=$(id -u "$name" 2>/dev/null) || die "set the computer up first: its user $name isn't there"
  [ -f "/etc/systemd/system/$unit" ] || die "set the computer up first: its firewall, $unit, isn't there"
  local want=()
  case $way in
    wireguard)
      [ -n "$config" ] || die "name the WireGuard file: --config <file>"
      [ -f "$config" ] && [ -r "$config" ] || die "can't read the WireGuard file $config"
      command -v wg >/dev/null || want+=(wireguard-tools) ;;
    tailscale)
      [ -n "$node" ] || die "name the exit node: --exit-node <name or address>"
      tailscaled=$(command -v tailscaled) && command -v tailscale >/dev/null ||
        die "Tailscale isn't installed here. Install it, then run this again: curl -fsSL https://tailscale.com/install.sh | sh" ;;&
    tailscale | isolated) command -v pasta >/dev/null || want+=(passt) ;;
    *) die "--exit takes wireguard, tailscale, isolated, off, or show" ;;
  esac
  # The way out inside the namespace: WireGuard's or Tailscale's interface, or, isolated, the uplink.
  if [ "$way" = isolated ]; then out=uplink0; fi
  command -v curl >/dev/null || want+=(curl)
  if [ ${#want[@]} -gt 0 ]; then
    [ "$pm" != apt ] || apt-get update -qq
    install_packages "${want[@]}"
  fi
  if [ "$way" = wireguard ]; then
    ip link add fxexitprobe type wireguard 2>/dev/null && ip link delete fxexitprobe ||
      die "this machine's kernel has no WireGuard, which Linux has had since 5.6"
  else
    pasta=$(command -v pasta)
  fi

  # A WireGuard file is read and checked before the exit there is now goes, so one that won't do changes nothing.
  # WireGuard's own keys go to wg setconf, as wg-quick strip would give them. wg-quick's are read here, or dropped: a
  # PostUp, PreDown, or any other command in the file never runs.
  local staged=""
  if [ "$way" = wireguard ]; then
    staged=$(umask 077 && mktemp -d)
    refuse() { rm -rf "$staged"; die "$* The computers' exit is as it was."; }
    local k v
    while read -r k v; do
      case $k in
        address) addrs+="${v//,/ } " ;;
        dns) servers+="${v//,/ } " ;;
        mtu) [[ $v =~ ^[0-9]{3,5}$ ]] && mtu=$v ;;
      esac
    done < <(umask 077 && awk -v keys="$staged/wg.conf" '
      { sub(/\r$/, ""); sub(/#.*/, "") }
      /^[[:space:]]*\[/ { gsub(/[[:space:]]/, ""); print > keys; next }
      /=/ {
        key = $0; sub(/=.*/, "", key); gsub(/[[:space:]]/, "", key); k = tolower(key)
        val = $0; sub(/^[^=]*=/, "", val); gsub(/^[[:space:]]+|[[:space:]]+$/, "", val)
        if (k ~ /^(privatekey|listenport|fwmark|publickey|presharedkey|allowedips|endpoint|persistentkeepalive)$/) print key " = " val > keys
        else if (k ~ /^(address|dns|mtu)$/) print k, val
      }' "$config")
    grep -qi '^privatekey *=' "$staged/wg.conf" && grep -qi '^endpoint *=' "$staged/wg.conf" ||
      refuse "That isn't a WireGuard file with a PrivateKey and a peer's Endpoint."
    local ok="" ip bits
    for a in $addrs; do
      ip=${a%/*} bits=""
      [[ $a != */* ]] || bits=${a#*/}
      [[ $bits =~ ^[0-9]{0,3}$ ]] || refuse "The Address $a in the WireGuard file isn't an address."
      if ipv4 "$ip"; then ok+="$ip/${bits:-32} "
      elif ipv6 "$ip"; then ok+="$ip/${bits:-128} " six=1
      else refuse "The Address $a in the WireGuard file isn't an address."; fi
    done
    addrs=${ok% }
    [ -n "$addrs" ] || refuse "The WireGuard file has no Address."
  fi
  exit_off "$way"
  install -d -m 0755 "$exits" "$exits/resolv"
  echo "$way" >"$exits/how"
  if [ -n "$staged" ]; then
    install -m 0600 "$staged/wg.conf" "$exits/wg.conf"
    rm -rf "$staged"
  fi
  # DNS: --dns, or the file's, or Cloudflare's. Names in a file's DNS line are search domains, which the computers don't need.
  [ -z "$dns" ] || servers=${dns//,/ }
  local keep=""
  for a in $servers; do if ipv4 "$a" || ipv6 "$a"; then keep+="$a "; fi; done
  servers=${keep:-1.1.1.1 1.0.0.1 }
  servers=${servers% }
  for a in $servers; do echo "nameserver $a"; done | head -n 3 >"$exits/resolv.conf"
  mkdir -p "/etc/netns/$name" && cp "$exits/resolv.conf" "/etc/netns/$name/resolv.conf"
  # The user's systemd, and tailscaled, read that in place of the machine's. Where resolv.conf is a link into /run,
  # systemd-resolved's or NetworkManager's, the folder it's in is covered: they replace the file by renaming another over
  # it, which would take a mount of the file itself away.
  real=$(readlink -f /etc/resolv.conf)
  if [ "$real" != /etc/resolv.conf ] && [[ $real == /run/* ]]; then
    cp "$exits/resolv.conf" "$exits/resolv/$(basename "$real")"
    bind="$exits/resolv:$(dirname "$real")"
  else
    bind="$exits/resolv.conf:/etc/resolv.conf"
  fi

  # Its firewall, in the namespace: out only by the exit, and there only to the internet and the exit's DNS. With
  # Tailscale, its own packets, which it marks, leave by the uplink; when tailscaled stops and takes its routes away, the
  # computers' traffic that would fall back to the uplink is refused. In, only replies.
  local dns4 dns6 mark="" asks4="" asks6=""
  dns4=$(for a in $servers; do if ipv4 "$a"; then echo "$a"; fi; done | paste -sd, -)
  dns6=$(for a in $servers; do if ipv6 "$a"; then echo "$a"; fi; done | paste -sd, -)
  [ -z "$dns4" ] || asks4="ip daddr { $dns4 } meta l4proto { tcp, udp } th dport 53 accept"
  [ -z "$dns6" ] || asks6="ip6 daddr { $dns6 } meta l4proto { tcp, udp } th dport 53 accept"
  [ "$way" != tailscale ] || mark='meta mark & 0xff0000 == 0x80000 oifname "uplink0" accept'
  cat >"$exits/firewall.nft" <<EOF
table inet fxbot_exit
delete table inet fxbot_exit
table inet fxbot_exit {
  chain output {
    type filter hook output priority 0; policy drop;
    oifname "lo" accept
    icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert, nd-router-solicit } accept
    $mark
    oifname "$out" jump out
    jump refuse
  }
  chain out {
    $asks4
    $asks6
    ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 } jump refuse
    ip6 daddr { ::1, fc00::/7, fe80::/10, fec0::/10, ff00::/8 } jump refuse
    accept
  }
  chain input {
    type filter hook input priority 0; policy drop;
    iifname "lo" accept
    ct state established,related accept
    icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert, nd-router-advert } accept
  }
  chain refuse {
    meta l4proto tcp reject with tcp reset
    reject with icmpx admin-prohibited
  }
}
EOF
  # The namespace and its way out, brought up at each boot before the user's systemd. WireGuard is made and configured in
  # the machine's namespace, where its socket stays and a hostname endpoint resolves, then moved in: inside, it's the only
  # way out there is.
  {
    printf '%s\n' '#!/bin/bash' "# Written by the computer plugin's setup.sh: the network $name's computers run in, and its way out." 'set -euo pipefail'
    printf 'ns=%s dir=%s tmp=fxexit%s\n' "$name" "$exits" "$uid"
    cat <<'EOF'
ip netns delete "$ns" 2>/dev/null || true
ip link delete "$tmp" 2>/dev/null || true
[ "${1:-}" != down ] || exit 0
ip netns add "$ns"
ip -n "$ns" link set lo up
ip netns exec "$ns" nft -f "$dir/firewall.nft"
EOF
    if [ "$way" = wireguard ]; then
      printf 'addrs="%s" mtu=%s six=%s\n' "$addrs" "$mtu" "$six"
      cat <<'EOF'
ip link add "$tmp" type wireguard
for try in $(seq 30); do
  wg setconf "$tmp" "$dir/wg.conf" && break
  [ "$try" -lt 30 ] || { ip link delete "$tmp"; exit 1; }
  sleep 2
done
ip link set "$tmp" netns "$ns"
ip -n "$ns" link set "$tmp" name exit0
for a in $addrs; do ip -n "$ns" addr add "$a" dev exit0; done
ip -n "$ns" link set exit0 mtu "$mtu" up
ip -n "$ns" route add default dev exit0
[ -z "$six" ] || ip -n "$ns" -6 route add default dev exit0
EOF
    fi
  } >"$exits/up.sh"
  chmod 0700 "$exits/up.sh"
  cat >"/etc/systemd/system/$exit_unit" <<EOF
[Unit]
Description=The network $name's computers run in, and its way out
Wants=network-online.target
After=network-online.target $unit
Before=user@$uid.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/bash $exits/up.sh
ExecStop=/bin/bash $exits/up.sh down

[Install]
WantedBy=multi-user.target
EOF
  mkdir -p "$(dirname "$(dropin_of "$uid")")"
  cat >"$(dropin_of "$uid")" <<EOF
[Unit]
Requires=$exit_unit
After=$exit_unit

[Service]
NetworkNamespacePath=/run/netns/$name
BindReadOnlyPaths=$bind
EOF
  # The uplink, for Tailscale's own packets or, isolated, for everything: pasta, as the computers' user, so its
  # connections are that user's, under this machine's firewall for it. It joins the namespace through the user's
  # systemd's process, a path AppArmor's profile for pasta allows, with the one capability that takes.
  if [ -n "$pasta" ]; then
    cat >"/etc/systemd/system/$uplink_unit" <<EOF
[Unit]
Description=The way out of $name's network, through this machine's connection, as $name
After=user@$uid.service
BindsTo=$exit_unit

[Service]
User=$name
AmbientCapabilities=CAP_SYS_ADMIN CAP_NET_ADMIN
CapabilityBoundingSet=CAP_SYS_ADMIN CAP_NET_ADMIN
ExecStart=/bin/sh -c 'exec $pasta --foreground --quiet --config-net -I uplink0 --no-map-gw --map-host-loopback none --map-guest-addr none -t none -u none -T none -U none --netns /proc/\$\$(systemctl show -p MainPID --value user@$uid.service)/ns/net'
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF
  fi
  if [ "$way" = tailscale ]; then
    echo "$node" >"$exits/node"
    cat >"/etc/systemd/system/$tailscale_unit" <<EOF
[Unit]
Description=Tailscale for $name's computers, in their network
After=$uplink_unit
BindsTo=$exit_unit

[Service]
NetworkNamespacePath=/run/netns/$name
BindReadOnlyPaths=$bind
RuntimeDirectory=$name-exit
StateDirectory=$name-exit
StateDirectoryMode=0700
ExecStart=$tailscaled --state=$tsdir/tailscaled.state --statedir=$tsdir --socket=$tssock --tun=exit0 --port=0
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  fi
  systemctl daemon-reload
  systemctl enable "$exit_unit" >/dev/null 2>&1
  echo "Running computers stop now, and start again on their bot's next call."
  systemctl stop "user@$uid.service"
  # One that doesn't come up leaves them stopped, since the user's systemd requires it: they reach nothing, rather than
  # go out this machine's own connection.
  systemctl start "$exit_unit" || {
    journalctl -u "$exit_unit" -n 5 --no-pager >&2
    die "the exit didn't come up, so the computers are stopped and reach nothing. Set an exit that works, or take it away: --exit off"
  }
  systemctl start "user@$uid.service"
  if [ -n "$pasta" ]; then systemctl enable --now "$uplink_unit" >/dev/null 2>&1; fi
  if [ "$way" = tailscale ]; then
    systemctl enable --now "$tailscale_unit" >/dev/null 2>&1
    for _ in $(seq 100); do [ -S "$tssock" ] && break; sleep 0.2; done
    # Signed in as a node of its own: a URL to open, the first time, for up to 10 minutes, so a sign-in nobody finishes
    # doesn't hold up the machine's other requests. Then the exit node, which needs the tailnet's map.
    ts up --reset --timeout=10m --hostname="$(hostname -s)-computers" --accept-dns=false --accept-routes=false --shields-up --netfilter-mode=off ${server:+--login-server="$server"} ||
      die "Tailscale didn't sign in within 10 minutes. Run this again, or take the exit away: --exit off"
    ts set --exit-node="$node" --exit-node-allow-lan-access=false || die "Tailscale has no exit node $node. See them with: sudo tailscale --socket $tssock exit-node list"
  fi
  for _ in $(seq 100); do curl -fsS --unix-socket "$sock" http://engine/_ping >/dev/null 2>&1 && break; sleep 0.2; done
  case $way in
    wireguard) echo "The computers' exit is WireGuard. What it needs from the file is in $exits, so the file can go." ;;
    tailscale) echo "The computers' exit is the Tailscale exit node $node." ;;
    isolated) echo "The computers have a network of their own." ;;
  esac
  exit_show
}

if [ -n "$way" ]; then
  [ -z "$remove" ] || die "--exit and --remove don't go together"
  case $way in
    show) exit_show ;;
    off)
      [ -f "$exits/how" ] || { echo "The computers have no exit."; exit 0; }
      exit_off
      echo "The computers reach the internet through this machine's network again." ;;
    *) exit_set ;;
  esac
  exit 0
fi

# Rootless podman when the system has 4.9 or newer, beside whichever engine fxbot runs on: it starts on a call, and
# doesn't depend on whose Docker this is. Where podman is older, the installed Docker, run rootless, if it can be. A
# user already on rootless Docker keeps it.
[ "$pm" != apt ] || apt-get update -qq
podman=$(podman --version 2>/dev/null | sed -n 's/.* \([0-9][0-9.]*\).*/\1/p') || true
[ -n "$podman" ] || podman=$(offered podman)
if [ -z "$engine" ]; then
  if [ -f "$home/.config/systemd/user/docker.service" ]; then engine=docker
  elif [ -n "$podman" ] && at_least 4.9 "$podman"; then engine=podman
  elif [ -n "$(docker_rootless)" ]; then engine=docker
  elif command -v docker >/dev/null && [ "$pm" = apt ]; then
    die "the computer needs podman 4.9 or newer, or a Docker that runs rootless. This machine has ${podman:+podman }${podman:-no podman}, and its Docker can't run rootless. Docker's own docker-ce can: $fix/#ubuntus-own-docker"
  elif command -v docker >/dev/null; then
    die "the computer needs podman 4.9 or newer, or a Docker that runs rootless, and this machine has ${podman:+podman }${podman:-no podman}, and a Docker that can't: $fix/#the-computer"
  else
    die "the computer needs podman 4.9 or newer, and this machine has ${podman:+podman }${podman:-none}. Docker's own docker-ce runs rootless too: $fix/#an-old-podman"
  fi
fi
[ "$engine" = podman ] || [ "$engine" = docker ] || die "--engine must be podman or docker"
# Without cgroups v2, the computers' limits on cpu, memory, and processes would silently do nothing.
[ "$(stat -fc %T /sys/fs/cgroup 2>/dev/null)" = cgroup2fs ] || die "this machine runs cgroups v1, and the computers' limits need v2: $fix/#cgroups-v1"
[ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo 1)" != 0 ] && [ "$(cat /proc/sys/user/max_user_namespaces 2>/dev/null || echo 1)" != 0 ] ||
  die "this machine keeps its users from making user namespaces, which a rootless engine needs: $fix/#no-user-namespaces"

need=(nftables)
# RHEL 9's curl is the package curl-minimal, which a package named curl would clash with.
command -v curl >/dev/null || need+=(curl)
[ "$pm" != apt ] || need+=(uidmap dbus-user-session)
# runuser and mountpoint, and awk, which a minimal image can leave out.
command -v runuser >/dev/null || need+=(util-linux)
command -v awk >/dev/null || need+=(gawk)
[ -z "$login" ] || command -v setfacl >/dev/null || need+=(acl)
if [ "$engine" = podman ]; then
  # podman 4.9's rootless network is slirp4netns, and 5's is pasta, from passt. podman 6 has only pasta.
  need+=(podman passt)
  at_least 5 "${podman:-0}" || need+=(slirp4netns)
else
  extras=$(docker_rootless)
  [ -n "$extras" ] || die "this machine's Docker can't run rootless. Docker's own docker-ce can, or use --engine podman: $fix/#ubuntus-own-docker"
  need+=("$extras" slirp4netns)
fi
[ -z "$selinux" ] || need+=(policycoreutils-python-utils)
install_packages "${need[@]}"
if [ "$engine" = podman ]; then
  version=$(podman --version | grep -oE '[0-9]+\.[0-9]+' | head -1)
  at_least 4.9 "$version" || die "podman $version is older than the 4.9 the computer needs. Docker's own docker-ce runs rootless here: $fix/#an-old-podman"
  # Each computer starts under podman's init, catatonit, which apt counts only as recommended, and so leaves out.
  command -v catatonit >/dev/null || [ -e /usr/libexec/podman/catatonit ] || [ -e /usr/lib/podman/catatonit ] ||
    install_packages catatonit
  binary=$(command -v podman)
else
  rootless=$(command -v dockerd-rootless.sh || echo /usr/share/docker.io/contrib/dockerd-rootless.sh)
  [ -x "$rootless" ] || die "dockerd-rootless.sh isn't installed: $fix/#ubuntus-own-docker"
  binary=$(command -v rootlesskit)
fi
# Ubuntu keeps unprivileged users from making user namespaces, but for programs an AppArmor profile lets.
if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] && ! grep -rqsF -- "$binary" /etc/apparmor.d; then
  die "this machine keeps unprivileged users from making user namespaces, and no AppArmor profile lets $binary. Install the engine from packages, which carry one, and run this again."
fi

# The user, its home, and 65,536 subordinate ids past every range taken.
if ! id "$name" >/dev/null 2>&1; then
  useradd --system --user-group --create-home --home-dir "$home" --shell /usr/sbin/nologin --comment "fxbot's computers" "$name"
fi
uid=$(id -u "$name")
gid=$(id -g "$name")
# A home that was there first, such as a disk of its own, is the user's too.
chown "$name:$name" "$home"
chmod 0750 "$home"
if ! grep -q "^$name:" /etc/subuid; then
  first=$(awk -F: 'BEGIN { m = 100000 } { if ($2 + $3 > m) m = $2 + $3 } END { print m }' /etc/subuid /etc/subgid)
  usermod --add-subuids "$first-$((first + 65535))" --add-subgids "$first-$((first + 65535))" "$name"
fi
# A system user's home gets no SELinux rules for home folders, so its podman's storage would keep /var/lib's label,
# which containers can't use. It gets /var/lib/containers' labels instead.
if [ -n "$selinux" ] && [ "$engine" = podman ]; then
  install -d -o "$name" -g "$name" "$home/.local" "$home/.local/share" "$store"
  semanage fcontext -a -e /var/lib/containers "$store" 2>/dev/null || true
  restorecon -R "$home/.local/share"
fi

# Its own systemd, with cpu, memory, and pids delegated: without them, rootless limits are silently dropped.
dropin=/etc/systemd/system/user@$uid.service.d/$name.conf
mkdir -p "$(dirname "$dropin")"
if [ "$(cat "$dropin" 2>/dev/null)" != "$(printf '[Service]\nDelegate=cpu memory pids')" ]; then
  printf '[Service]\nDelegate=cpu memory pids\n' >"$dropin"
  systemctl daemon-reload
  systemctl try-restart "user@$uid.service"
fi
loginctl enable-linger "$name"
for _ in $(seq 100); do [ -S "/run/user/$uid/systemd/private" ] && break; sleep 0.1; done
[ -S "/run/user/$uid/systemd/private" ] || die "$name's systemd didn't start"
# The user's bus, unless its systemd started it already: openSUSE's refuses a start by hand.
for _ in $(seq 10); do
  as systemctl --user is-active -q dbus.socket && break
  as systemctl --user start dbus.socket 2>/dev/null || sleep 0.5
done
as systemctl --user is-active -q dbus.socket || die "$name's user bus didn't start. See: sudo journalctl _UID=$uid"

# The engine's socket, in a folder of its own, which the app mounts: a socket made again keeps its path.
install -d -o "$name" -g "$name" -m 0750 "$run"
config=$home/.config
if [ "$engine" = podman ]; then
  install -d -o "$name" -g "$name" "$config" "$config/systemd" "$config/systemd/user" "$config/systemd/user/podman.socket.d"
  printf '[Socket]\nListenStream=\nListenStream=%s\nSocketMode=0660\n' "$sock" >"$config/systemd/user/podman.socket.d/fxbot.conf"
  as systemctl --user daemon-reload
  as systemctl --user enable podman.socket >/dev/null 2>&1
  as systemctl --user restart podman.socket
else
  # The unit dockerd-rootless-setuptool.sh writes, with the socket moved. An empty --group leaves the socket the user's
  # own group: the default, docker, lands on a subordinate gid inside RootlessKit's namespace.
  install -d -o "$name" -g "$name" "$config" "$config/docker" "$config/systemd" "$config/systemd/user"
  printf '{ "hosts": ["unix://%s"] }\n' "$sock" >"$config/docker/daemon.json"
  cat >"$config/systemd/user/docker.service" <<EOF
[Unit]
Description=Docker, rootless, for fxbot's computers

[Service]
Environment=PATH=$(dirname "$rootless"):/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ExecStart=$rootless --group=
ExecReload=/bin/kill -s HUP \$MAINPID
TimeoutSec=0
RestartSec=2
Restart=always
StartLimitBurst=3
StartLimitInterval=60s
LimitNOFILE=infinity
LimitNPROC=infinity
LimitCORE=infinity
TasksMax=infinity
Delegate=yes
Type=notify
NotifyAccess=all
KillMode=mixed

[Install]
WantedBy=default.target
EOF
  chown -R "$name:$name" "$config"
  as systemctl --user daemon-reload
  as systemctl --user enable docker.service >/dev/null 2>&1
  as systemctl --user restart docker.service
fi
chown -R "$name:$name" "$config"

# The firewall: its connections reach the internet and DNS, and nothing on this machine, its tailnet, or its networks.
# DNS goes to the machine's resolvers, and, as rootless Docker's containers ask them, systemd-resolved's upstream ones.
# The second file is there only where systemd-resolved runs, so awk's complaint about the other is no stop.
mkdir -p /etc/fxbot
{
  printf '%s\n' '#!/bin/bash' 'set -euo pipefail' "table=$table" "uid=$uid" "rules=$rules"
  cat <<'SCRIPT'
servers=$(awk '/^nameserver/ { print $2 }' /etc/resolv.conf /run/systemd/resolve/resolv.conf 2>/dev/null | sort -u) || true
dns4=$(grep -v : <<<"$servers" | paste -sd, - || true)
dns6=$(grep : <<<"$servers" | paste -sd, - || true)
lan4=$(ip -4 -o route show scope link 2>/dev/null | awk '$1 ~ /^([0-9]{1,3}\.){3}[0-9]{1,3}\/[0-9]+$/ { print $1 }' | sort -u | paste -sd, -) || true
lan6=$(ip -6 -o route show scope link 2>/dev/null | awk '$1 ~ /^[0-9a-fA-F:]+\/[0-9]+$/ { print $1 }' | sort -u | paste -sd, -) || true
accept4="" accept6="" refuse4="" refuse6=""
[ -z "$dns4" ] || accept4="ip daddr { $dns4 } meta l4proto { tcp, udp } th dport 53 accept"
[ -z "$dns6" ] || accept6="ip6 daddr { $dns6 } meta l4proto { tcp, udp } th dport 53 accept"
[ -z "$lan4" ] || refuse4="ip daddr { $lan4 } jump refuse"
[ -z "$lan6" ] || refuse6="ip6 daddr { $lan6 } jump refuse"
next=$(mktemp "$rules.XXXXXX")
trap 'rm -f "$next"' EXIT
cat >"$next" <<EOF
table inet $table
delete table inet $table
table inet $table {
  chain output {
    type filter hook output priority 0; policy accept;
    meta skuid $uid jump computers
  }
  chain computers {
    $accept4
    $accept6
    fib daddr type local jump refuse
    $refuse4
    $refuse6
    ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 } jump refuse
    ip6 daddr { ::1, fc00::/7, fe80::/10, fec0::/10, ff00::/8 } jump refuse
  }
  chain refuse {
    meta l4proto tcp reject with tcp reset
    reject with icmpx admin-prohibited
  }
}
EOF
mv "$next" "$rules"
/usr/sbin/nft -f "$rules"
SCRIPT
} >"$refresh"
cat >"$monitor" <<EOF
#!/bin/bash
set -euo pipefail
ip monitor address route link | while read -r _; do
  sleep 1
  systemctl reload --no-block "$unit"
done
EOF
# Early, before the network, as Debian's nftables.service: with systemd's default dependencies it would wait for
# sysinit.target, which cloud-init's network stage comes before, and the cycle drops that stage at boot. It writes its
# rules first, so it waits for the local filesystems, writable.
cat >"/etc/systemd/system/$unit" <<EOF
[Unit]
Description=The firewall for $name's computers
DefaultDependencies=no
After=local-fs.target
Before=network-pre.target shutdown.target
Wants=network-pre.target
Conflicts=shutdown.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/bash $refresh
ExecReload=/bin/bash $refresh
ExecStop=/usr/sbin/nft delete table inet $table

[Install]
WantedBy=multi-user.target
EOF
cat >"/etc/systemd/system/$watch" <<EOF
[Unit]
Description=Connected-route updates for $name's firewall
After=$unit
BindsTo=$unit

[Service]
ExecStartPre=/bin/bash $refresh
ExecStart=/bin/bash $monitor
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$unit" "$watch" >/dev/null 2>&1
systemctl reload-or-restart "$unit"
systemctl restart "$watch"

# Who reaches the socket: the app's container through compose.computer.yaml, which the fxbot command adds, or a
# checkout's login. On SELinux, a confined container can't connect to an engine's socket, and this container holds the
# engine anyway, so its labels are off.
if [ -n "$release" ]; then
  untangle || true
  if [ -f "$compose" ] && ! grep -qxF "$marker" "$compose"; then
    die "$compose is someone else's. Add to it: the volume $run:/run/fxbot-computer and group_add $gid on the fxbot service."
  fi
  {
    printf '%s\nservices:\n  fxbot:\n    volumes: [ "%s:/run/fxbot-computer" ]\n    group_add: [ "%s" ]\n' "$marker" "$run" "$gid"
    [ -z "$selinux" ] || printf '    security_opt: [ label=disable ]\n'
  } >"$compose"
  "$install/fxbot" up
fi
[ -z "$login" ] || usermod -aG "$name" "$login"

for _ in $(seq 100); do [ -S "$sock" ] && break; sleep 0.2; done
# The login's own services keep the groups they started with until its last session ends, so it reaches the socket by
# an ACL too, which holds at once, and holds for the socket the engine makes again.
if [ -n "$login" ]; then
  setfacl -m "u:$login:x" "$home"
  setfacl -m "u:$login:x,d:u:$login:rw" "$run"
  [ ! -S "$sock" ] || setfacl -m "u:$login:rw" "$sock"
fi
info=$(curl -fsS --unix-socket "$sock" http://engine/info) || die "the engine doesn't answer on $sock. See: sudo journalctl _UID=$uid"
grep -q 'name=rootless' <<<"$info" || die "the engine on $sock isn't rootless"
echo "The computers' engine is ready: $engine, rootless, for the user $name."
if [ -n "$release" ]; then
  echo "fxbot reaches it at /run/fxbot-computer/engine.sock."
else
  echo "fxbot reaches it at $sock${login:+, as $login}. The computer plugin finds it there when its user is fxbot-computer; otherwise set its engine setting to that path."
fi
echo "In place: the user $name and its home $home, its systemd, $rules and $unit${release:+, and $compose}${login:+, and the groups of $login}."
