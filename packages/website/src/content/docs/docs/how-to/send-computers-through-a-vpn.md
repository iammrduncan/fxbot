---
title: "Send the computers through a VPN"
description: "Where the bots' computers reach the internet from: through WireGuard to a VM of your own or to Mullvad, through a Tailscale exit node, or from a network of their own. The machine holds it, out of the computers' reach."
---

The bots' [computers](/docs/how-to/give-bots-a-computer/) reach the internet from your machine's own connection, under a firewall that keeps them off your network. You can send them out somewhere else instead: through an exit. The sites they visit then see the exit's address, not yours. The exit can be:
- a VM of your own
- a VPN such as Mullvad
- a Tailscale exit node

You set it on the machine, with `fxbot computer exit`, which asks for your password. Once it's set, the computers run in a network of their own, and their only way out is the exit:
- **Nothing a bot does on its computer turns it off.**
- **When the exit goes down, the computers reach nothing** until it's back. Their traffic never goes out your own connection instead.

Only the computers go through the exit. fxbot's own requests, such as to your models, still go out from your machine.

You need the computer set up first. The commands below are the app's. On a server, run them with `sudo`, as `sudo fxbot computer exit …`. On a Mac, the exit is set inside the computer's VM, and it can be WireGuard or a network of their own, but not Tailscale. Running computers stop when the exit changes, and start again on their bot's next call.

## Through a VM of your own

A small VM at a cloud provider, such as a droplet at DigitalOcean, makes a WireGuard exit of your own.

1. Make a VM with Debian or Ubuntu. Where its cloud has a firewall of its own, such as DigitalOcean's cloud firewalls, let UDP port 51820 in.
2. On the VM, run the exit's script, which comes with the computer plugin:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/iammrduncan/fxbot/main/plugins/computer/host/exit-server.sh | sudo bash
   ```

   It installs WireGuard and makes the VM an exit. Its clients reach the internet through it, and nothing else: not the VM's own services, not its private networks, and not its cloud's metadata. It prints a WireGuard file for one machine, and saves it as `/root/fxbot-exit-2.conf`. Run it again for another machine. When the VM's own address isn't the one the internet reaches it at, add `--endpoint <address>`.
3. Copy that file to fxbot's machine, then run:

   ```sh
   fxbot computer exit wireguard fxbot-exit-2.conf
   ```

   It says where the computers reach the internet from now: the VM's address.

The file holds the tunnel's key, so keep it private. fxbot keeps what it needs from it, readable only by root, so you can delete the file once the exit works.

## Through Mullvad

1. On [mullvad.net](https://mullvad.net), sign in and open the WireGuard configuration page from your account. Generate a key, choose Linux and a location, and download the file. Each key takes one of the account's five devices.
2. Run:

   ```sh
   fxbot computer exit wireguard mullvad-se-got-wg-001.conf
   ```

It goes the same way for any VPN that gives you a WireGuard file. fxbot reads the file's keys, addresses, and DNS. It never runs the commands a file may hold, such as a kill switch's `PostUp` lines: the computers' network is their kill switch.

## Through a Tailscale exit node

On Linux, with [Tailscale](https://tailscale.com) installed on the machine. The computers join your tailnet as a node of their own, named for the machine with `-computers`, apart from the machine's own Tailscale.

1. Have an exit node on your tailnet: a device you've made one and approved, or one of Mullvad's, through Tailscale's Mullvad add-on, where the computers' node takes one of its licenses.
2. Run, with the exit node's name or Tailscale address:

   ```sh
   fxbot computer exit tailscale my-exit-node
   ```

3. It prints a URL. Open it to sign the computers' node in, and the exit is set.

`--login-server <url>` signs in to another control server, such as your own Headscale.

The computers' node runs with shields up, so nothing on your tailnet connects to it. It takes no routes from the tailnet, and no DNS. The computers reach the internet through the exit node, and none of your tailnet. When Tailscale stops, the computers reach nothing until it's back.

## A network of their own, with no tunnel

```sh
fxbot computer exit isolated
```

The computers' engine and every computer run in a network of their own, with nothing of your machine in it: none of its addresses, its loopback, or the services listening on it. They reach the internet through your machine's connection, under the same firewall as before.

## See where they go out

```sh
fxbot computer exit
```

This shows which exit is set, and the address and country the computers reach the internet from. It finds them by asking fxbot.sh through the exit. With WireGuard, it also says when the tunnel last heard from the other end.

The computers' DNS goes through the exit too: to the WireGuard file's DNS server, such as Mullvad's 10.64.0.1, or else to Quad9's, 9.9.9.9. To use others, add `--dns`, as in `fxbot computer exit wireguard <file> --dns 1.1.1.1,1.0.0.1`.

## Turn it off

```sh
fxbot computer exit off
```

The computers reach the internet through your machine's network again. With Tailscale, the computers' node signs out. `fxbot computer off` takes an exit away with the rest of the computer's setup.

## When the computers can't reach the internet

- **`fxbot computer exit` says "They can't reach the internet now":** the exit isn't answering.
  - With WireGuard, "It has had no handshake yet" means the VM or the VPN never answered. Check that the VM is running, that its cloud's firewall lets UDP in, and the file's `Endpoint`.
  - With Tailscale, check that the exit node is online and approved.
- **The computer doesn't start at all, and Settings › Computer says the engine doesn't answer:** the exit didn't come up when the machine started, so the computers' engine didn't either. On the machine, `journalctl -u fxbot-computer-exit` says why. To go without the exit, run `fxbot computer exit off`.

The [computer's reference](/docs/reference/computer/#an-exit) lists what the exit sets up on the machine.
